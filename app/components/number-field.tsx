import { useEffect, useMemo, useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { useElementSize } from "~/hooks/use-chatcn-pro-effect-image";
import {
  useEffectMotion,
  useFrameClock,
} from "~/hooks/use-chatcn-pro-effect-motion";
import { useThemeColor } from "~/hooks/use-chatcn-pro-theme-color";
import { rgbaToCss } from "~/lib/chatcn-pro-effects";
import type { DubiasFingerprint } from "~/lib/dubias.server";

/** CSS px per number. */
const CELL_WIDTH = 44;
const CELL_HEIGHT = 28;
/** Fast enough to finish a reply of about 300 numbers before the next model takes over. */
const PER_SECOND = 90;
/** Numbers keep this far from `[data-quiet]` elements, then darken over the fade distance. CSS px. */
const CLEARANCE = 24;
const FADE = 180;
/** Fade at the top and bottom of the section, in CSS px. */
const EDGE_FADE = 140;
const STRONGEST = 0.24;

/**
 * A background of numbers: a real reply from the model on show, copied in order, with its favorite
 * in the accent color. Each model writes on where the last one stopped.
 */
export function NumberField({ fingerprint }: { fingerprint: DubiasFingerprint }) {
  const { counts, reply } = fingerprint;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cellsRef = useRef<Array<{ number: number; favorite: boolean } | undefined>>([]);
  const cursorRef = useRef(0);
  const turnRef = useRef({ reply, start: 0, written: 0 });
  const size = useElementSize(canvasRef);
  const ink = useThemeColor("var(--chatcn-fg)", canvasRef);
  const accent = useThemeColor("var(--chatcn-accent)", canvasRef);
  const { running, reducedMotion } = useEffectMotion(canvasRef);
  const favorite = useMemo(() => counts.indexOf(Math.max(...counts)) + 1, [counts]);
  const columns = Math.floor(size.width / CELL_WIDTH);
  const rows = Math.floor(size.height / CELL_HEIGHT);
  const margin = (size.width - columns * CELL_WIDTH) / 2;

  // Surfaces only as the section settles into view, so it never scrolls in as a block. Halfway
  // through the scroll, the section fills the screen.
  const { scrollYProgress } = useScroll({
    target: canvasRef,
    offset: ["start end", "end start"],
  });
  const opacity = useTransform(scrollYProgress, [0.3, 0.45, 0.55, 0.7], [0, 1, 1, 0]);

  /** Returns how strongly a cell shows, from 0 next to the content to 1 far away from it. */
  function measureStrength() {
    const canvas = canvasRef.current!;
    const origin = canvas.getBoundingClientRect();
    const quiet = Array.from(
      canvas.parentElement!.querySelectorAll("[data-quiet]"),
      (element) => element.getBoundingClientRect()
    );

    return (cell: number) => {
      const y = Math.floor(cell / columns) * CELL_HEIGHT;
      const centerX = origin.left + margin + ((cell % columns) + 0.5) * CELL_WIDTH;
      const centerY = origin.top + y + CELL_HEIGHT / 2;
      const distance = Math.min(
        ...quiet.map((rect) =>
          Math.hypot(
            Math.max(rect.left - centerX, centerX - rect.right, 0),
            Math.max(rect.top - centerY, centerY - rect.bottom, 0)
          )
        )
      );
      const edge = Math.min(y, size.height - y - CELL_HEIGHT);
      return Math.max(Math.min((distance - CLEARANCE) / FADE, edge / EDGE_FADE, 1), 0);
    };
  }

  function paint(cell: number, strength: number) {
    const ctx = canvasRef.current!.getContext("2d")!;
    const x = margin + (cell % columns) * CELL_WIDTH;
    const y = Math.floor(cell / columns) * CELL_HEIGHT;
    ctx.clearRect(x, y, CELL_WIDTH, CELL_HEIGHT);

    const entry = cellsRef.current[cell];
    if (!entry || strength === 0) return;
    ctx.globalAlpha = strength * (entry.favorite ? 1 : STRONGEST);
    ctx.fillStyle = rgbaToCss(entry.favorite ? accent : ink);
    ctx.fillText(String(entry.number), x + CELL_WIDTH / 2, y + CELL_HEIGHT / 2);
  }

  /** Writes numbers into the next cells, passing over the ones too close to the content. */
  function write(numbers: number[]) {
    const strengthOf = measureStrength();
    const total = columns * rows;

    for (const number of numbers) {
      for (let tries = 0; tries < total; tries++) {
        const cell = cursorRef.current % total;
        const strength = strengthOf(cell);
        cursorRef.current = cell + 1;
        cellsRef.current[cell] =
          strength > 0 ? { number, favorite: number === favorite } : undefined;
        paint(cell, strength);
        if (strength > 0) break;
      }
    }
  }

  // Resizing clears the canvas, and a new theme needs new colors.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    ctx.scale(dpr, dpr);
    ctx.font = `11px ${getComputedStyle(canvas).fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const strengths = Array.from({ length: columns * rows }, (_, cell) => cell).map(
      measureStrength()
    );
    if (reducedMotion) {
      const visible = strengths.filter((strength) => strength > 0).length;
      cursorRef.current = 0;
      write(Array.from({ length: visible }, (_, i) => reply[i % reply.length]));
    } else {
      strengths.forEach((strength, cell) => paint(cell, strength));
    }
  }, [size.width, size.height, ink, accent, reducedMotion]);

  useFrameClock(
    (time) => {
      if (turnRef.current.reply !== reply) turnRef.current = { reply, start: time, written: 0 };
      const turn = turnRef.current;
      const due = Math.floor((time - turn.start) * PER_SECOND);
      write(reply.slice(turn.written, due));
      turn.written = Math.min(due, reply.length);
    },
    { running: running && size.width > 0, fps: 20 }
  );

  return (
    <motion.canvas
      ref={canvasRef}
      aria-hidden
      style={{ opacity }}
      className="absolute inset-0 -z-10 size-full"
    />
  );
}
