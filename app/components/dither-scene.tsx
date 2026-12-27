import { useEffect, useMemo, useRef, useState } from "react";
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
import { Ear, type EarShape } from "~/lib/ear";
import { HIDDEN, Peek } from "~/lib/peek";
import { type Point, sharedStrand } from "~/lib/strand";
import { trackOnce } from "~/lib/track";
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
const TRAIN_SPEED = { left: 0.8, bottom: 0.35, top: 0.35 };
/** How far the wind carries hair and ribbons one head radius away from the head, in head radii. */
const WIND = 0.2;
/** Frame rates of the parts that move in held frames. */
const HAIR_FPS = 4;
const RIBBON_FPS = 6;
const AHOGE_FPS = 10;
/** With text on the left, how much of the picture is cut off on the right. */
const CROP_RIGHT = 0.15;
/** With text below, the column of the picture that stays centered when its sides are cut off. */
const CENTER = 0.55;
/** With text above, how large the radius of her head is at most, as a share of the box. */
const HEAD_RADIUS = { height: 0.42, width: 0.36 };
/** She stays out until the page is this far from its end, in CSS px. */
const HIDE_AFTER = 200;

const FRAGMENT = `${GLSL.luminance}${GLSL.bayer}${GLSL.simplex}${GLSL.hash}
uniform sampler2D u_image;
uniform sampler2D u_still;
uniform sampler2D u_mask;
uniform vec4 u_light;
uniform vec4 u_dark;
uniform vec4 u_paper;
uniform float u_cell;
uniform float u_contrast;
uniform vec2 u_scale;
uniform vec2 u_offset;
uniform float u_clearTop;
uniform float u_clearBottom;
uniform float u_pictureAspect;
uniform vec2 u_vanish;
uniform float u_trainSpeed;
uniform vec3 u_head;
uniform vec2 u_ribbons;
uniform vec4 u_leftEar;
uniform vec4 u_rightEar;
uniform vec2 u_flick;
uniform float u_annoyed;
uniform float u_rise;
uniform vec4 u_mouthA;
uniform vec4 u_mouthB;
uniform vec4 u_leftBrow;
uniform vec4 u_rightBrow;
uniform vec4 u_ahogeA;
uniform vec4 u_ahogeB;
uniform vec4 u_ahogeC;
uniform vec4 u_ahogeD;
uniform float u_hairTime;
uniform float u_ribbonTime;
uniform float u_lod;
uniform float u_stillLod;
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
  return chatcnTone(chatcnLuma(textureLod(u_still, uv, u_stillLod).rgb), u_contrast, 0.0);
}

// How far the wind carries the hair and ribbons at a place in the picture. It blows in through the
// window on the left. A gust leans everything to the right and lifts it, the far side a little
// later, and lets it fall back, but never past where it hangs, against the wind. Waves run from
// root to tip, wider in a stronger gust. Hair on the near side, painted flaring out to the left, is
// pressed against the head all the time. The ears, above the middle, are left alone.
vec2 wind(vec2 uv, float time, bool ribbon) {
  vec2 p = (uv - u_head.xy) * vec2(u_pictureAspect, 1.0) / u_head.z;
  float free = max(length(p) - 1.0, 0.0);
  float late = time - 0.25 * p.x;
  float gust = 0.5 + 0.5 * chatcnSimplex(vec3(late * 0.35, 0.0, 3.0));
  // Neighboring locks of hair fall out of step; a ribbon is one piece of cloth.
  float lock = ribbon ? p.x : 2.0 * chatcnSimplex(vec3(p.x * 2.5, late * 0.2, 9.0));
  float wave = sin(6.0 * free - (ribbon ? 5.0 : 7.0) * late + lock);
  float press = ribbon ? 0.0 : 1.0 - smoothstep(-1.0, 0.0, p.x);
  float swing = press + gust * (0.7 + 0.5 * wave) * (1.0 - 0.4 * press);
  // Sideways to the way they hang, so that nothing stretches.
  vec2 across = ribbon ? vec2(0.88, -0.47) : vec2(0.98, -0.2);
  return across * swing * pow(free, 1.3) * smoothstep(0.0, 0.3, p.y)
    * ${WIND} * u_head.z / vec2(u_pictureAspect, 1.0);
}

// Whether a place in the picture is right of the line where the ribbons begin.
bool onRibbons(vec2 uv) {
  vec2 p = (uv - u_head.xy) * vec2(u_pictureAspect, 1.0) / u_head.z;
  return p.y > 0.0 && p.x > u_ribbons.x + u_ribbons.y * p.y;
}

// How far a flicking ear has moved there: all of it turns about its root, so the tip goes farthest.
vec2 flick(vec2 uv, vec4 ear, float bend) {
  vec2 square = vec2(u_pictureAspect, 1.0);
  vec2 axis = (ear.zw - ear.xy) * square;
  vec2 side = vec2(-axis.y, axis.x);
  vec2 p = (uv - ear.xy) * square / dot(axis, axis);
  float grip = clamp(dot(p, axis), 0.0, 1.2) * (1.0 - smoothstep(0.7, 1.1, abs(dot(p, side))));
  return side * bend * grip / square;
}

// How much of a cell the ahoge covers, then how far along it that is, 0 at the root to 1 at the tip:
// a strand along its eight points that gets thinner.
vec2 ahoge(vec2 uv, float cellHeight) {
  vec2 points[8] = vec2[8](u_ahogeA.xy, u_ahogeA.zw, u_ahogeB.xy, u_ahogeB.zw,
    u_ahogeC.xy, u_ahogeC.zw, u_ahogeD.xy, u_ahogeD.zw);
  vec2 p = uv * vec2(u_pictureAspect, 1.0);
  vec2 nearest = vec2(-1.0, 0.0);
  for (int i = 0; i < 7; i++) {
    vec2 along = points[i + 1] - points[i];
    float share = clamp(dot(p - points[i], along) / dot(along, along), 0.0, 1.0);
    float tipward = (float(i) + share) / 7.0;
    float inside = mix(0.028, 0.01, tipward) * u_head.z - distance(p, points[i] + along * share);
    if (inside > nearest.x) nearest = vec2(inside, tipward);
  }
  return vec2(clamp(nearest.x / cellHeight + 0.5, 0.0, 1.0), nearest.y);
}

// How far a point is from the stretch between two others.
float stretchDistance(vec2 p, vec2 from, vec2 to) {
  vec2 along = to - from;
  return distance(p, from + along * clamp(dot(p - from, along) / dot(along, along), 0.0, 1.0));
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
  // along a slant that leaves the lower corner to the bio; at the bottom the figure too; at the top
  // all around the head.
  vec2 coarseUv = imageUv(coarse, u_cell);
  float presence;
  if (u_clearTop > 0.5) {
    vec2 p = (coarseUv - u_head.xy) * vec2(u_pictureAspect, 1.0) / u_head.z;
    presence = smoothstep(-1.15, -0.3, p.y) * (1.0 - smoothstep(1.8, 3.2, abs(p.x)));
  } else if (u_clearBottom > 0.5) {
    presence = 1.0 - hem(uv.y);
  } else {
    presence = smoothstep(0.04, 0.28, coarseUv.x - 0.11 * uv.y);
  }

  // The figure layer: half-size cells, its edge thresholded by a Bayer matrix so it frays. Hair,
  // ribbons and ears move over the still rest of it, each in held frames of its own. Where she
  // hides, all of it rises in whole cells in front of the background.
  vec2 fineUv = imageUv(fine, fineSize);
  float rowHeight = u_cell / u_resolution.y * u_scale.y;
  fineUv.y += floor(u_rise / rowHeight + 0.5) * rowHeight;
  vec2 looseUv = fineUv - wind(fineUv, u_ribbonTime, true);
  if (!onRibbons(looseUv)) looseUv = fineUv - wind(fineUv, u_hairTime, false)
    - flick(fineUv, u_leftEar, u_flick.x) - flick(fineUv, u_rightEar, u_flick.y);
  float still = textureLod(u_mask, fineUv, 0.0).r;
  float loose = textureLod(u_mask, looseUv, 0.0).b;
  float figure = min(still + loose, 1.0);
  // Edge shimmer: around the matte's edge, read from a blurred copy of it, noise pushes cells in
  // and out of the figure, so the outline glints. Away from the edge (the face, the body) the
  // figure holds still.
  float soft = min(
    textureLod(u_mask, fineUv, u_maskLod).r + textureLod(u_mask, looseUv, u_maskLod).b, 1.0);
  float edge = 1.0 - abs(soft * 2.0 - 1.0);
  figure += edge * 0.7 * chatcnSimplex(vec3(fine * 0.18, u_time * 0.9));
  float cellHeight = fineSize / u_resolution.y * u_scale.y;
  vec2 strand = ahoge(fineUv, cellHeight);
  figure = max(figure, strand.x);
  if (u_clearBottom > 0.5) figure *= 1.0 - hem((fine.y + 0.5) * fineSize / u_resolution.y);
  if (u_figure > 0.0 && figure > chatcnBayer(fine, 4)) {
    vec3 rgb = loose >= still * 0.5
      ? textureLod(u_image, looseUv, max(0.0, u_lod - 1.0)).rgb
      : textureLod(u_still, fineUv, max(0.0, u_stillLod - 1.0)).rgb;
    // The painted hair's own colors: like the crown at the root, sunlit toward the tip.
    if (strand.x > 0.5) rgb = mix(vec3(0.87, 0.76, 0.72), vec3(0.98, 0.88, 0.74), strand.y);
    if (u_annoyed > 0.5) {
      vec2 p = fineUv * vec2(u_pictureAspect, 1.0);
      float mouth = min(stretchDistance(p, u_mouthA.xy, u_mouthA.zw), min(
        stretchDistance(p, u_mouthA.zw, u_mouthB.xy), stretchDistance(p, u_mouthB.xy, u_mouthB.zw)));
      float brows = min(stretchDistance(p, u_leftBrow.xy, u_leftBrow.zw),
        stretchDistance(p, u_rightBrow.xy, u_rightBrow.zw));
      // Skin from just below hides the painted mouth. Over it go black lines, like a doodle.
      vec2 below = fineUv + vec2(0.0, 0.076 * u_head.z);
      if (mouth < 0.036 * u_head.z) rgb = textureLod(u_still, below, max(0.0, u_stillLod - 1.0)).rgb;
      if (mouth < 0.55 * cellHeight || brows < cellHeight) rgb = vec3(0.0);
    }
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

/** The start of the frame shown at a time, at a frame rate. */
function hold(time: number, rate: number) {
  return Math.floor(time * rate) / rate;
}

/** Where the picture leaves room for text. With text on top, she hides behind the end of the page. */
type ClearSide = "left" | "bottom" | "top";

/** Places the picture so that image UV = box UV * scale + offset. */
function placePicture(
  clear: ClearSide,
  boxAspect: number,
  pictureAspect: number,
  cropTop: number,
  [headX, headY, headRadius]: readonly [number, number, number]
) {
  const across = boxAspect / pictureAspect;
  if (clear === "top") {
    // The head in the middle, hidden below the bottom edge down to its ears.
    const down = headRadius / Math.min(HEAD_RADIUS.height, HEAD_RADIUS.width * boxAspect);
    return {
      scale: [down * across, down],
      offset: [headX - (down * across) / 2, headY + HIDDEN * headRadius - down],
    } as const;
  }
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
  /** `src` without the hair, ribbons and ears that move, filled in with what lies behind them. */
  stillSrc?: string;
  /**
   * Mattes at the same framing as `src`: red is the figure on `stillSrc`, green the window panes,
   * blue the hair, ribbons and ears.
   */
  maskSrc?: string;
  /** Center of the head and the radius within which its hair holds still, in picture UV and heights. */
  head: readonly [number, number, number];
  /**
   * The line that parts her hair from the ribbons beside it: how far right of the head's center it
   * starts and how far it leans out on the way down, in head radii.
   */
  ribbons: readonly [number, number];
  /** The left and the right ear. */
  ears: readonly [EarShape, EarShape];
  /** Eight points along the ahoge at rest, from root to tip, in picture heights. */
  ahoge: readonly Point[];
  /** Lines drawn on her face when she is annoyed, in picture heights. */
  scowl: {
    mouth: readonly [Point, Point, Point, Point];
    leftBrow: readonly [Point, Point];
    rightBrow: readonly [Point, Point];
  };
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
  /** With text on top, called with how far she has risen from hiding, in CSS px. */
  onRise?: (distance: number) => void;
  className?: string;
}

/**
 * A picture in two dither layers. The background is coarse 1 bit: a train carriage that holds
 * still, with light passing outside its window. The figure, cut out by `maskSrc`, steps forward
 * through 1 bit, 4 tones and color in finer cells. After that wind moves its hair and ribbons, its
 * ears twitch now and then, its outline shimmers, and every so often it re-scans through the same
 * steps. The pointer can flick the ears, which annoys her after a while, and push the ahoge around.
 * With text on top only her ears show, until the page is scrolled hard past its end or she gets
 * annoyed. Left alone she sneaks back. Drawn through the chatcn effect engine, so it pauses
 * offscreen, in hidden tabs and under reduced motion.
 */
export function DitherScene({
  src,
  stillSrc,
  maskSrc,
  head,
  ribbons,
  ears,
  ahoge,
  scowl,
  vanish,
  alt,
  clear,
  cropTop = 0,
  pixelSize = 5,
  contrast = 1.15,
  saturation = 0.45,
  quiet = 0.5,
  onRise,
  className,
}: DitherSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<EffectHandle | null>(null);
  const rescanRef = useRef({ start: -Infinity, next: FIRST_RESCAN });
  const size = useElementSize(rootRef);
  const picture = useEffectImage(src);
  const still = useEffectImage(src && stillSrc);
  const mask = useEffectImage(src && maskSrc);
  const colors = useEffectColors({}, rootRef);
  const motion = useEffectMotion(rootRef);
  const [unsupported, setUnsupported] = useState(false);
  const image = picture.image;
  // The parts with a life of their own.
  const loose = useMemo(() => {
    if (!image) return null;
    const aspect = imageAspect(image);
    return {
      leftEar: new Ear(ears[0], aspect, 4),
      rightEar: new Ear(ears[1], aspect, 12),
      strand: sharedStrand(ahoge, [head[0] * aspect, head[1]]),
      peek: new Peek(),
    };
  }, [image, ears, ahoge, head]);
  const ready =
    !!image &&
    !!loose &&
    !!still.image &&
    !!mask.image &&
    size.width > 0 &&
    colors.version > 0;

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
      const { leftEar, rightEar, strand, peek } = loose;
      const now = performance.now() / 1000;
      const annoyed = leftEar.isAnnoyed(now) || rightEar.isAnnoyed(now);
      if (!settled) {
        // Scenes share the strand, so it runs on a clock that they share too.
        strand.advance(hold(now, AHOGE_FPS));
        if (clear === "top") peek.feel(annoyed);
        peek.advance(time);
        if (leftEar.isRubbed || rightEar.isRubbed) trackOnce("ear_rubbed");
        if (annoyed) trackOnce("ika_annoyed");
        if (strand.isFlipped) trackOnce("ahoge_flipped");
        if (peek.isOut) trackOnce("ika_popped_out");
      }
      // In whole cells, so that she and what she pushes move together.
      const { scale } = placePicture(clear, size.width / size.height, imageAspect(image), cropTop, head);
      const pictureHeight = size.height / scale[1];
      const rise = Math.round((peek.rise * head[2] * pictureHeight) / pixelSize) * pixelSize;
      onRise?.(rise);
      const [a, b, c, d, e, f, g, h] = strand.points;
      handle.setUniforms({
        u_flick: settled ? [0, 0] : [leftEar.bendAt(time), rightEar.bendAt(time)],
        u_annoyed: annoyed,
        u_rise: rise / pictureHeight,
        u_ahogeA: [...a, ...b],
        u_ahogeB: [...c, ...d],
        u_ahogeC: [...e, ...f],
        u_ahogeD: [...g, ...h],
        u_hairTime: hold(time, HAIR_FPS),
        u_ribbonTime: hold(time, RIBBON_FPS),
        u_background: settled ? 1.05 : Math.min(time / BACKGROUND_IN, 1) * 1.05,
        u_figure: figure,
      });
      handle.render(time);
    },
    { running: motion.running && ready, fps: 30 }
  );

  // The pointer moves the ears and the ahoge that it brushes. This listens on the window because the
  // text lies over the picture.
  useEffect(() => {
    if (!ready || motion.reducedMotion) return;
    const aspect = imageAspect(image);
    const page = document.documentElement;
    const hero = rootRef.current!.parentElement!;
    let last: Point | null = null;
    const locate = ({ clientX, clientY }: MouseEvent | Touch): Point => {
      const box = rootRef.current!.getBoundingClientRect();
      const { scale, offset } = placePicture(clear, box.width / box.height, aspect, cropTop, head);
      return [
        (((clientX - box.left) / box.width) * scale[0] + offset[0]) * aspect,
        ((clientY - box.top) / box.height) * scale[1] + offset[1] + loose.peek.rise * head[2],
      ];
    };
    const isNearLoosePart = (point: Point) =>
      [loose.leftEar, loose.rightEar, loose.strand].some((part) => part.isNear(point));
    const onMove = (event: PointerEvent) => {
      // Another scene may have the pointer, and it moves the same strand.
      if (!hero.contains(event.target as Node)) {
        if (last) onLeave();
        return;
      }
      const point = locate(event);
      hero.style.cursor = isNearLoosePart(point) ? "grab" : "";
      if (last) {
        const time = event.timeStamp / 1000;
        loose.leftEar.brush(last, point, time);
        loose.rightEar.brush(last, point, time);
      }
      loose.strand.touch(point);
      loose.peek.notice();
      last = point;
    };
    // The mouse left the scene or the page, or a finger the screen.
    const onLeave = () => {
      last = null;
      hero.style.cursor = "";
      loose.leftEar.release();
      loose.rightEar.release();
      loose.strand.release();
    };
    // A finger that lands on an ear or the ahoge plays with it. Anywhere else it scrolls the page.
    const onTouch = (event: TouchEvent) => {
      if (isNearLoosePart(locate(event.touches[0]))) event.preventDefault();
    };
    // Pulling at them with the button down would select the text.
    const onPress = (event: MouseEvent) => {
      if (isNearLoosePart(locate(event))) event.preventDefault();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    page.addEventListener("pointerleave", onLeave);
    hero.addEventListener("touchstart", onTouch, { passive: false });
    hero.addEventListener("mousedown", onPress);
    return () => {
      window.removeEventListener("pointermove", onMove);
      page.removeEventListener("pointerleave", onLeave);
      hero.removeEventListener("touchstart", onTouch);
      hero.removeEventListener("mousedown", onPress);
      hero.style.cursor = "";
    };
  }, [ready, motion.reducedMotion, image, clear, cropTop, head, loose]);

  // Scrolling hard past the end of the page brings her out.
  useEffect(() => {
    if (!loose || motion.reducedMotion || clear !== "top") return;
    const { peek } = loose;
    const page = document.documentElement;
    const distanceToEnd = () => page.scrollHeight - window.innerHeight - window.scrollY;
    const isAtEnd = () => distanceToEnd() < 4;
    let touchY: number | null = null;
    const onWheel = (event: WheelEvent) => {
      // Firefox counts a mouse wheel in lines.
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1;
      peek.wheel(event.deltaY * unit, isAtEnd());
    };
    const onTouchStart = (event: TouchEvent) => {
      // A finger on an ear is playing with it, not scrolling.
      touchY = event.defaultPrevented ? null : event.touches[0].clientY;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (touchY === null) return;
      const { clientY } = event.touches[0];
      if (isAtEnd()) peek.push(1.5 * (touchY - clientY));
      touchY = clientY;
    };
    const putBack = () => {
      peek.reset();
      onRise?.(0);
    };
    const onScroll = () => {
      if (distanceToEnd() > HIDE_AFTER) peek.hide();
      // Offscreen her clock stands still, so she would not get back by herself.
      if (rootRef.current!.getBoundingClientRect().top > window.innerHeight) putBack();
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("scroll", onScroll);
      putBack();
    };
  }, [loose, motion.reducedMotion, clear, onRise]);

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
      cropTop,
      head
    );
    const lod = (source: HTMLImageElement, footprint: number) =>
      coverLod(
        source.naturalWidth,
        source.naturalHeight,
        width / scale[0],
        height / scale[1],
        footprint
      );
    const [light, dark] =
      colorLuminance(colors.ink) >= colorLuminance(colors.paper)
        ? [colors.ink, colors.paper]
        : [colors.paper, colors.ink];
    handle.setTexture("u_image", image);
    handle.setTexture("u_still", still.image!);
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
      u_head: head,
      u_ribbons: ribbons,
      u_leftEar: ears[0],
      u_rightEar: ears[1],
      u_mouthA: [...scowl.mouth[0], ...scowl.mouth[1]],
      u_mouthB: [...scowl.mouth[2], ...scowl.mouth[3]],
      u_leftBrow: [...scowl.leftBrow[0], ...scowl.leftBrow[1]],
      u_rightBrow: [...scowl.rightBrow[0], ...scowl.rightBrow[1]],
      u_vanish: vanish,
      u_trainSpeed: TRAIN_SPEED[clear],
      u_scale: scale,
      u_offset: offset,
      u_clearTop: clear === "top",
      u_clearBottom: clear === "bottom",
      u_lod: lod(image, cell),
      u_stillLod: lod(still.image!, cell),
      u_maskLod: lod(mask.image!, EDGE_BAND * dpr),
    });
    clock.renderNow();
  }, [ready, image, still.image, mask.image, size.width, size.height, colors, head, ribbons, ears, scowl, vanish, clear, cropTop, pixelSize, contrast, saturation, quiet, clock]);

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
            clear === "left" && "object-right mask-l-from-45% mask-l-to-75%",
            clear === "bottom" && "mask-b-from-70%",
            clear === "top" && "object-[50%_20%] mask-t-from-50%",
            unsupported ? "block" : "hidden forced-colors:block"
          )}
        />
      )}
    </div>
  );
}
