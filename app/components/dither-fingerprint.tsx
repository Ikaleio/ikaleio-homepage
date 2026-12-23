import { useEffect, useMemo, useRef } from "react";
import { type ElementSize, useElementSize } from "~/hooks/use-chatcn-pro-effect-image";
import {
  useEffectMotion,
  useFrameClock,
} from "~/hooks/use-chatcn-pro-effect-motion";
import {
  useEffectColors,
  useThemeColor,
} from "~/hooks/use-chatcn-pro-theme-color";
import { useLanguage } from "~/hooks/use-language";
import {
  cellPixels,
  createEffect,
  type EffectDataTexture,
  type EffectHandle,
  GLSL,
} from "~/lib/chatcn-pro-effects";
import type { DubiasFingerprint } from "~/lib/dubias.server";

/** CSS px per dither cell. */
const PIXEL_SIZE = 2;
/** Seconds a blank print takes to grow out from its center before the first scan. */
const GROW = 0.8;
/** Seconds per model, and how much of that the scan from 1 to 355 takes. */
const HOLD = 3.5;
const SCAN = 1.5;
/** Where the scan is once a print has settled, and where it ends, in rounds. */
const SETTLED = 1.5;
const END = HOLD / SCAN;
/** Shape of the print, in canvas heights: how much each axis is squeezed, the rim, and the reach of a bend. */
const SQUEEZE = [1.42, 1.16] as const;
const RIM = 0.47;
const PUSH = 0.07;
/** CSS px between the rim and a number next to it. */
const LABEL_GAP = 18;
/** Spreads each number over its neighbors, so a favorite bends the ridges smoothly. */
const REACH = 18;
const SPREAD = Array.from({ length: REACH * 2 + 1 }, (_, k) =>
  Math.exp(-((k - REACH) ** 2) / 90)
);

const NUMBERS = 355;

interface Print {
  model: string;
  favorite: number;
  /** How often the model picks its favorite, relative to an even spread. */
  top: number;
  /** How far each number pushes the ridges, -1 to 1. */
  bends: number[];
}

function toPrint({ model, counts }: DubiasFingerprint): Print {
  const mean = counts.reduce((sum, count) => sum + count, 0) / NUMBERS;
  const rates = counts.map((count) => count / mean);
  const top = Math.max(...rates);

  // The power flattens sampling noise and lets real favorites stand out.
  const pulls = rates.map((rate) => Math.sign(rate - 1) * Math.abs(rate - 1) ** 1.6);
  const bends = pulls.map((_, i) =>
    SPREAD.reduce(
      (sum, weight, k) => sum + weight * pulls[(i + k - REACH + NUMBERS) % NUMBERS],
      0
    )
  );
  // Each print fills the same range. Newer models pick so evenly that they would all look like
  // plain ovals otherwise.
  const strongest = Math.max(...bends.map(Math.abs));
  return {
    model,
    favorite: rates.indexOf(top) + 1,
    top,
    bends: bends.map((bend) => bend / strongest),
  };
}

/** One row of bends per print, one texel per number. */
function toTexture(prints: Print[]): EffectDataTexture {
  return {
    data: Uint8Array.from(
      prints.flatMap(({ bends }) => bends.map((bend) => ((bend + 1) / 2) * 255))
    ),
    width: NUMBERS,
    height: prints.length,
  };
}

const FRAGMENT = `${GLSL.bayer}${GLSL.simplex}
uniform sampler2D u_prints;
uniform vec4 u_ink;
uniform vec4 u_paper;
uniform vec4 u_accent;
uniform float u_cell;
uniform float u_hasFrom;
uniform float u_from;
uniform float u_to;
uniform vec2 u_favorite;
uniform float u_scan;
uniform float u_grow;

const float TAU = 6.2831853;
const float RIDGES = 19.0;

float bend(float turn, float row) {
  return textureLod(u_prints, vec2(turn, row), 0.0).r * 2.0 - 1.0;
}

void main() {
  vec2 cell = floor(chatcnPx() / u_cell);
  vec2 p = ((cell + 0.5) * u_cell - 0.5 * u_resolution) / u_resolution.y;

  // The numbers run clockwise from the top, about one per degree. The offset keeps the center row
  // off zero, where atan is undefined.
  float turn = fract(atan(p.x, 1e-5 - p.y) / TAU);

  // The scan hand turns the old print into the new one, whose ridges overshoot right behind it.
  float behind = u_scan - turn;
  float scanned = smoothstep(0.0, 0.03, behind);
  float wake = step(0.0, behind) * exp(-22.0 * behind);
  float push = mix(bend(turn, u_from) * u_hasFrom, bend(turn, u_to) * (1.0 + 0.6 * wake), scanned);

  // The favorite lights up as the hand passes and dithers out before the next scan, so only one is
  // ever lit. It keeps being written: light runs along it from the center to the rim, as often as
  // the model picks it. x is its turn, y its pick rate.
  float away = abs(fract(turn - u_favorite.x + 0.5) - 0.5);
  float lit = scanned * (1.0 - smoothstep(${(END - 0.3).toFixed(2)}, ${(END - 0.05).toFixed(2)}, u_scan));
  bool favorite = away < 0.012 && chatcnBayer(cell, 8) < lit;
  float radius = length(p * vec2(${SQUEEZE.join(", ")}));
  float pulse = exp(-5.0 * fract(u_time * u_favorite.y * 0.45 - radius / ${RIM}));

  // Oval ridges, uneven like skin, pushed outward where the model picks a number more often.
  float skin = 0.05 * chatcnSimplex(vec3(p * 2.2, u_time * 0.06));
  float ridge = radius + skin - ${PUSH} * push * smoothstep(0.02, 0.36, radius);
  float tone = smoothstep(0.1, 1.0, 0.5 + 0.5 * cos(TAU * RIDGES * ridge));
  tone = max(tone, 0.8 * wake);
  // The light fades before the rim, so the outline holds still.
  if (favorite) tone = max(tone, pulse * (1.0 - smoothstep(0.24, 0.36, ridge)));
  tone *= 1.0 - smoothstep(0.36, ${RIM}, ridge);
  tone *= 1.0 - smoothstep(u_grow * 0.7 - 0.12, u_grow * 0.7, radius);

  if (tone <= chatcnBayer(cell, 8)) {
    out_color = u_paper;
    return;
  }
  out_color = favorite ? u_accent : u_ink;
}`;

/** Puts a number just outside the rim, where the print has it. */
function pinToRim(label: HTMLElement, number: number, bend: number, size: ElementSize) {
  const angle = ((number - 0.5) / NUMBERS) * Math.PI * 2;
  const x = Math.sin(angle);
  const y = -Math.cos(angle);
  const rim = (RIM + PUSH * bend) / Math.hypot(x * SQUEEZE[0], y * SQUEEZE[1]);
  const distance = rim * size.height + LABEL_GAP;
  label.textContent = String(number);
  label.style.transform = `translate(${size.width / 2 + x * distance}px, ${size.height / 2 + y * distance}px) translate(-50%, -50%)`;
}

/**
 * Fingerprints drawn from the Dubias reference library. The numbers 1 to 355 go around the print,
 * and the ridges bulge toward the ones a model writes most. A hand scans from 1 to 355 to bring in
 * each model.
 */
export function DitherFingerprint({
  fingerprints,
  current,
  onChange,
}: {
  fingerprints: DubiasFingerprint[];
  /** Index of the model on show. The scan moves it on through `onChange`. */
  current: number;
  onChange: (index: number) => void;
}) {
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handRef = useRef<HTMLSpanElement>(null);
  const favoriteRef = useRef<HTMLSpanElement>(null);
  const handleRef = useRef<EffectHandle | null>(null);
  const size = useElementSize(rootRef);
  const colors = useEffectColors({}, rootRef);
  const accent = useThemeColor("var(--chatcn-accent)", rootRef);
  const motion = useEffectMotion(rootRef);
  const ready = size.width > 0 && colors.version > 0;
  const prints = useMemo(() => fingerprints.map(toPrint), [fingerprints]);

  useEffect(() => {
    const handle = createEffect(canvasRef.current!, { fragment: FRAGMENT });
    handle.setTexture("u_prints", toTexture(prints), { wrap: "repeat" });
    handleRef.current = handle;
    return () => {
      handle.dispose();
      handleRef.current = null;
    };
  }, [prints]);

  const clock = useFrameClock(
    (time) => {
      const handle = handleRef.current;
      if (!handle || !ready) return;
      const settled = motion.reducedMotion;
      const round = Math.max(Math.floor((time - GROW) / HOLD), 0);
      const index = round % prints.length;
      // 0 to 1 while the hand goes around, then on past 1 so its wake dies out.
      const scan = settled ? SETTLED : (time - GROW - round * HOLD) / SCAN;
      const { favorite, top, bends } = prints[index];
      const favoriteTurn = (favorite - 0.5) / NUMBERS;
      handle.setUniforms({
        u_hasFrom: round > 0,
        u_from: ((Math.max(round - 1, 0) % prints.length) + 0.5) / prints.length,
        u_to: (index + 0.5) / prints.length,
        u_favorite: [favoriteTurn, top],
        u_scan: scan,
        u_grow: settled ? 1 : Math.min(time / GROW, 1),
      });
      handle.render(time);

      const hand = handRef.current!;
      const pinned = favoriteRef.current!;
      hand.hidden = scan <= 0 || scan >= 1;
      if (!hand.hidden) {
        const number = Math.ceil(scan * NUMBERS);
        pinToRim(hand, number, bends[number - 1], size);
      }
      pinned.hidden = scan < favoriteTurn || scan > END - 0.15;
      if (!pinned.hidden) pinToRim(pinned, favorite, bends[favorite - 1], size);
      onChange(index);
    },
    { running: motion.running && ready, fps: 30 }
  );

  useEffect(() => {
    const handle = handleRef.current;
    if (!handle || !ready) return;
    handle.resize(size.width, size.height);
    handle.setUniforms({
      u_ink: colors.ink,
      u_paper: colors.paper,
      u_accent: accent,
      u_cell: cellPixels(PIXEL_SIZE, handle.size.dpr),
    });
    clock.renderNow();
  }, [ready, prints, size.width, size.height, colors, accent, clock]);

  const { model, favorite, top } = prints[current];

  return (
    <figure data-quiet>
      <div
        ref={rootRef}
        role="img"
        aria-label={t("dubiasPrintAlt")}
        className="relative aspect-[5/4] w-full"
      >
        <canvas
          ref={canvasRef}
          aria-hidden
          className="absolute inset-0 size-full [image-rendering:pixelated]"
        />
        <span
          ref={handRef}
          hidden
          className="absolute top-0 left-0 text-xs text-chatcn-fg-subtle tabular-nums"
        />
        <span
          ref={favoriteRef}
          hidden
          className="absolute top-0 left-0 text-xs font-medium text-chatcn-accent tabular-nums"
        />
      </div>
      <figcaption className="mt-4 flex justify-between gap-4 border-t border-chatcn-border pt-3 text-xs text-chatcn-fg-subtle tabular-nums">
        <span className="text-chatcn-fg">{model}</span>
        <span>
          {t("dubiasFavorite")} <span className="text-chatcn-accent">{favorite}</span> ×
          {top.toFixed(1)}
        </span>
      </figcaption>
    </figure>
  );
}
