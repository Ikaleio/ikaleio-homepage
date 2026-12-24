import { useEffect, useRef, useState } from "react";
import {
  useEffectImage,
  useElementSize,
} from "~/hooks/use-chatcn-pro-effect-image";
import {
  useEffectMotion,
  useFrameClock,
} from "~/hooks/use-chatcn-pro-effect-motion";
import {
  colorLuminance,
  useEffectColors,
} from "~/hooks/use-chatcn-pro-theme-color";
import {
  cellPixels,
  coverLod,
  createEffect,
  type EffectHandle,
  GLSL,
  imageAspect,
} from "~/lib/chatcn-pro-effects";
import { cn } from "~/lib/utils";

/** Seconds the background takes to rise out of the paper. */
const BACKGROUND_IN = 1.4;
/** When the figure starts stepping forward, and how long its three tone steps take. */
const FIGURE_AT = 0.6;
const FIGURE_IN = 0.9;
/** The figure re-scans now and then: first at this time, then every 12 to 16 seconds. */
const FIRST_RESCAN = 8;
/** How long each re-scan step (1 bit, then 4 tones) holds before color returns. */
const RESCAN_STEP = 0.3;
/** Width of the shimmering band around the figure's edge, in CSS px. */
const EDGE_BAND = 8;
/**
 * How fast the light outside passes, in heights of the eye above the ground per second, by the side
 * the text is on. With text on the left only the slow, far end of the window shows.
 */
const TRAIN_SPEED = { left: 0.8, bottom: 0.35 };
/** With text on the left, how much of the picture is cut off on the right. */
const CROP_RIGHT = 0.15;
/** With text below, the column of the picture that stays centered when its sides are cut off. */
const CENTER = 0.55;

const FRAGMENT = `${GLSL.luminance}${GLSL.bayer}${GLSL.simplex}${GLSL.hash}
uniform sampler2D u_image;
uniform sampler2D u_mask;
uniform vec4 u_light;
uniform vec4 u_dark;
uniform vec4 u_paper;
uniform float u_cell;
uniform float u_contrast;
uniform vec2 u_scale;
uniform vec2 u_offset;
uniform float u_clearLeft;
uniform float u_pictureAspect;
uniform vec2 u_vanish;
uniform float u_trainSpeed;
uniform float u_lod;
uniform float u_background;
uniform float u_figure;
uniform float u_saturation;
uniform float u_quiet;
uniform float u_maskLod;

vec2 imageUv(vec2 cell, float size) {
  return (cell + 0.5) * size / u_resolution * u_scale + u_offset;
}

// How far the picture has dissolved into the text below it, 0 to 1.
float hem(float y) {
  return smoothstep(0.72, 0.98, y);
}

float tone(vec2 uv) {
  return chatcnTone(chatcnLuma(textureLod(u_image, uv, u_lod).rgb), u_contrast, 0.0);
}

// Light and shade passing outside, about -1 to 1. It lies on one flat plane, the ground below the
// horizon and the clouds above it, that slides toward the vanishing point. Perspective alone makes
// it fast up close and slow at the horizon, without a seam anywhere.
float passing(vec2 uv) {
  vec2 p = (uv - vec2(0.5, u_vanish.y)) * vec2(u_pictureAspect, 1.0);
  vec2 along = normalize(vec2((u_vanish.x - 0.5) * u_pictureAspect, 1.0));
  vec2 plane = vec2(p.x, 1.0) / max(abs(p.y), 0.01);
  float forward = dot(plane, along) - u_time * u_trainSpeed;
  float sideways = dot(plane, vec2(-along.y, along.x));
  float light = chatcnSimplex(vec3(vec2(forward, sideways) * 0.6, p.y > 0.0 ? 0.0 : 7.0));
  return light * smoothstep(0.02, 0.2, abs(p.y));
}

void main() {
  vec2 px = chatcnPx();
  float fineSize = max(1.0, floor(u_cell * 0.5));
  vec2 fine = floor(px / fineSize);
  vec2 coarse = floor(px / u_cell);
  vec2 uv = (coarse + 0.5) * u_cell / u_resolution;

  // The background rises out of the paper from left to right, scattered so the front reads as dither.
  if (0.7 * uv.x + 0.3 * chatcnHash(coarse) > u_background) {
    out_color = u_paper;
    return;
  }

  // Toward the text the picture thins out into bare ground: on the left the background alone,
  // along a slant that leaves the lower corner to the bio; at the bottom the figure too.
  vec2 coarseUv = imageUv(coarse, u_cell);
  float presence = u_clearLeft > 0.5
    ? smoothstep(0.04, 0.28, coarseUv.x - 0.11 * uv.y)
    : 1.0 - hem(uv.y);

  // The figure layer: half-size cells, its edge thresholded by a Bayer matrix so it frays.
  vec2 fineUv = imageUv(fine, fineSize);
  float figure = textureLod(u_mask, fineUv, 0.0).r;
  // Edge shimmer: around the matte's edge, read from a blurred copy of it, noise pushes cells in
  // and out of the figure, so the outline glints. Away from the edge (the face, the body) the
  // figure holds still.
  float soft = textureLod(u_mask, fineUv, u_maskLod).r;
  float edge = 1.0 - abs(soft * 2.0 - 1.0);
  figure += edge * 0.7 * chatcnSimplex(vec3(fine * 0.18, u_time * 0.9));
  if (u_clearLeft < 0.5) figure *= 1.0 - hem((fine.y + 0.5) * fineSize / u_resolution.y);
  if (u_figure > 0.0 && figure > chatcnBayer(fine, 4)) {
    vec3 rgb = textureLod(u_image, fineUv, max(0.0, u_lod - 1.0)).rgb;
    float t = chatcnBayer(fine, 8);
    // Held steps, as in the dither reveal: 1 bit, then 4 tones, then 4 levels per channel.
    if (u_figure < 0.67) {
      float steps = u_figure < 0.34 ? 1.0 : 3.0;
      float l = chatcnTone(chatcnLuma(rgb), u_contrast, 0.0);
      out_color = mix(u_dark, u_light, clamp(floor(l * steps + t) / steps, 0.0, 1.0));
    } else {
      // Muted color: the figure reads first by its finer cells, not by saturation.
      rgb = mix(vec3(chatcnLuma(rgb)), rgb, u_saturation);
      vec3 tone = clamp((rgb - 0.5) * u_contrast + 0.5, 0.0, 1.0);
      out_color = vec4(floor(tone * 3.0 + t) / 3.0, 1.0);
    }
    return;
  }

  // The background layer: coarse 1 bit. The dither grid holds still. Outside the window the light
  // passes under it.
  float l = tone(coarseUv);
  if (textureLod(u_mask, coarseUv, 0.0).g > 0.5) l *= 1.0 + 0.45 * passing(coarseUv);
  vec4 marks = mix(u_dark, u_light, clamp(floor(l * presence + chatcnBayer(coarse, 8)), 0.0, 1.0));
  // Background marks sit partway to the paper, so the figure is the only full-strength layer.
  out_color = mix(u_paper, marks, u_quiet);
}`;

/** Where the picture leaves room for text. */
type ClearSide = "left" | "bottom";

/** Places the picture so that image UV = box UV * scale + offset. */
function placePicture(
  clear: ClearSide,
  boxAspect: number,
  pictureAspect: number,
  cropTop: number
) {
  const across = boxAspect / pictureAspect;
  if (clear === "left") {
    // Full height, against the right edge.
    return { scale: [across, 1], offset: [1 - CROP_RIGHT - across, 0] } as const;
  }
  // Covers the box, against the top edge.
  return across < 1
    ? ({ scale: [across, 1], offset: [CENTER - across / 2, cropTop] } as const)
    : ({ scale: [1, 1 / across], offset: [0, cropTop] } as const);
}

interface DitherSceneProps {
  src?: string;
  /** Mattes at the same framing as `src`: red is the figure, green the window panes. */
  maskSrc?: string;
  /** Where lines along the train meet, in picture UV. Its y is the horizon. */
  vanish: readonly [number, number];
  alt: string;
  /** The side where the picture dissolves into plain ground, to make room for text. */
  clear: ClearSide;
  /** With text below, how much of the picture is cut off at the top, 0 to 1. */
  cropTop?: number;
  /** CSS px per background cell; the figure uses half. */
  pixelSize?: number;
  contrast?: number;
  /** Figure color, 0 gray to 1 original. */
  saturation?: number;
  /** Background mark strength, 0 paper to 1 full ink. */
  quiet?: number;
  className?: string;
}

/**
 * A picture in two dither layers. The background is coarse 1 bit: a train carriage that holds
 * still, with light passing outside its window. The figure, cut out by `maskSrc`, steps forward
 * through 1 bit, 4 tones and color in finer cells. After that its inside holds still while its
 * outline shimmers, and every so often it re-scans through the same steps. Drawn through the
 * chatcn effect engine, so it pauses offscreen, in hidden tabs and under reduced motion.
 */
export function DitherScene({
  src,
  maskSrc,
  vanish,
  alt,
  clear,
  cropTop = 0,
  pixelSize = 5,
  contrast = 1.15,
  saturation = 0.45,
  quiet = 0.5,
  className,
}: DitherSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<EffectHandle | null>(null);
  const rescanRef = useRef({ start: -Infinity, next: FIRST_RESCAN });
  const size = useElementSize(rootRef);
  const picture = useEffectImage(src);
  const mask = useEffectImage(src && maskSrc);
  const colors = useEffectColors({}, rootRef);
  const motion = useEffectMotion(rootRef);
  const [unsupported, setUnsupported] = useState(false);
  const image = picture.image;
  const ready =
    !!image && !!mask.image && size.width > 0 && colors.version > 0;

  useEffect(() => {
    // One backing pixel per figure cell, scaled up by a whole number of screen pixels.
    const cell = Math.max(1, Math.round((window.devicePixelRatio * pixelSize) / 2));
    const handle = createEffect(canvasRef.current!, {
      fragment: FRAGMENT,
      maxDpr: window.devicePixelRatio / cell,
    });
    handleRef.current = handle;
    return () => {
      handle.dispose();
      handleRef.current = null;
    };
  }, [pixelSize]);

  const clock = useFrameClock(
    (time) => {
      const handle = handleRef.current;
      if (!handle || !ready) return;
      const settled = motion.reducedMotion;
      // Tone stage of the figure: 0 hidden, under 0.34 1 bit, under 0.67 4 tones, else color.
      let figure = 0;
      if (settled) {
        figure = 1;
      } else if (time >= FIGURE_AT) {
        const rescan = rescanRef.current;
        if (time >= rescan.next) {
          rescan.start = time;
          rescan.next = time + 12 + Math.random() * 4;
        }
        const since = time - rescan.start;
        figure =
          since < RESCAN_STEP
            ? 0.2
            : since < RESCAN_STEP * 2
              ? 0.5
              : Math.max(0.01, Math.min((time - FIGURE_AT) / FIGURE_IN, 1));
      }
      handle.setUniforms({
        u_background: settled ? 1.05 : Math.min(time / BACKGROUND_IN, 1) * 1.05,
        u_figure: figure,
      });
      handle.render(time);
    },
    { running: motion.running && ready, fps: 30 }
  );

  // Everything that changes only with the pictures, the box or the theme.
  useEffect(() => {
    const handle = handleRef.current;
    if (!handle || !ready) return;
    handle.resize(size.width, size.height);
    if (handle.mode === "none") {
      setUnsupported(true);
      return;
    }
    const { width, height, dpr } = handle.size;
    const cell = cellPixels(pixelSize, dpr);
    const { scale, offset } = placePicture(
      clear,
      width / height,
      imageAspect(image),
      cropTop
    );
    const [light, dark] =
      colorLuminance(colors.ink) >= colorLuminance(colors.paper)
        ? [colors.ink, colors.paper]
        : [colors.paper, colors.ink];
    handle.setTexture("u_image", image);
    // Mipmapped, so a blurred read of the matte finds the band around its edge.
    handle.setTexture("u_mask", mask.image!);
    handle.setUniforms({
      u_light: light,
      u_dark: dark,
      u_paper: colors.paper,
      u_cell: cell,
      u_contrast: contrast,
      u_saturation: saturation,
      u_quiet: quiet,
      u_pictureAspect: imageAspect(image),
      u_vanish: vanish,
      u_trainSpeed: TRAIN_SPEED[clear],
      u_scale: scale,
      u_offset: offset,
      u_clearLeft: clear === "left",
      u_lod: coverLod(
        image.naturalWidth,
        image.naturalHeight,
        width / scale[0],
        height / scale[1],
        cell
      ),
      u_maskLod: coverLod(
        mask.image!.naturalWidth,
        mask.image!.naturalHeight,
        width / scale[0],
        height / scale[1],
        EDGE_BAND * dpr
      ),
    });
    clock.renderNow();
  }, [ready, image, mask.image, size.width, size.height, colors, vanish, clear, cropTop, pixelSize, contrast, saturation, quiet, clock]);

  return (
    <div
      ref={rootRef}
      role="img"
      aria-label={alt}
      className={cn("relative overflow-hidden bg-chatcn-bg", className)}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className="absolute inset-0 size-full [image-rendering:pixelated] forced-colors:hidden"
      />
      {src && (
        <img
          src={src}
          alt=""
          aria-hidden
          className={cn(
            "absolute inset-0 size-full object-cover",
            clear === "left"
              ? "object-right mask-l-from-45% mask-l-to-75%"
              : "mask-b-from-70%",
            unsupported ? "block" : "hidden forced-colors:block"
          )}
        />
      )}
    </div>
  );
}
