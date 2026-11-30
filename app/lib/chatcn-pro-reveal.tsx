"use client"

/**
 * chatcn Pro reveal kit: the frame, the shared props and the small math every image reveal uses.
 *
 * Usage
 * ```tsx
 * import { RevealFrame, revealLayerClass, stageAt } from "@/lib/chatcn-pro-reveal"
 * import { useReveal } from "@/hooks/use-chatcn-pro-reveal"
 *
 * const reveal = useReveal({ src, progress, revealed, duration: 1600, still: 0.4, onRevealed })
 * // draw the effect at reveal.t (0 to 1) into a canvas, then:
 * <RevealFrame slot="my-reveal" state={reveal} src={src} alt={alt}>
 *   <canvas ref={canvasRef} aria-hidden className={revealLayerClass(reveal, drawn)} />
 * </RevealFrame>
 * ```
 *
 * The frame layers the effect under the real `<img>`. The image stays transparent until the
 * reveal ends, then fades in on top in 200 ms, so the swap never dips through the paper. The
 * image keeps the accessible name, shows plainly under forced colors and when a host blocks
 * canvas access, and a polite live region announces the alt text once the picture is in.
 */

import type * as React from "react"
import { Button } from "~/components/ui/chatcn/button"
import { ImageOffIcon, RotateCcwIcon } from "~/lib/chatcn-icons"
import { coverRect } from "~/lib/chatcn-pro-dither"
import type { EffectRGBA } from "~/lib/chatcn-pro-effects"
import { cn } from "~/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Shared types
 * -----------------------------------------------------------------------------------------------*/

/** `"3:2"`, `"16/9"` or a number (width over height). */
export type RevealAspectRatio = number | `${number}:${number}` | `${number}/${number}`

/**
 * - `loading`: no image yet, or it is still downloading.
 * - `ready`: the image is in memory and the reveal waits (`revealed={false}`, or progress at 0).
 * - `revealing`: the effect is running.
 * - `revealed`: the plain image is showing.
 * - `error`: the image did not load.
 */
export type RevealStatus = "loading" | "ready" | "revealing" | "revealed" | "error"

/** Props every reveal takes. */
export interface RevealBaseProps
  extends Omit<React.ComponentProps<"div">, "children" | "onError" | "onLoad"> {
  /** The image. Leave it out while the generation is on its way: the frame holds its shape. */
  src?: string
  /** Required. The accessible name, announced once the image is revealed. */
  alt: string
  /**
   * Real job progress, 0 to 1. The reveal follows it through an honest driver that never runs
   * backwards and finishes when it reaches 1. `null` means running with no numbers: the reveal
   * creeps. Leave it out to reveal on a timer with `revealed` and `duration`.
   */
  progress?: number | null
  /** Timer mode. `false` holds the first frame; `true` (default) plays once the image loads. */
  revealed?: boolean
  /** Timer mode length in ms. Each reveal has its own default. */
  duration?: number
  /** Called once per image when the plain image is showing. */
  onRevealed?: () => void
  onStatusChange?: (status: RevealStatus) => void
  /** Sets the frame before the image loads, so nothing shifts. Without it the image decides. */
  aspectRatio?: RevealAspectRatio
  width?: number
  height?: number
  /** Ground while loading and under the effect. Any CSS color or token. Default `var(--chatcn-bg)`. */
  paper?: string
  /** What the live region says once revealed. Default `Image ready: <alt>`. `false` stays quiet. */
  announcement?: string | false
  /** What the error state says. */
  errorText?: React.ReactNode
  /** Label of the retry button in the error state. Default "Reload image". */
  retryLabel?: string
  imgClassName?: string
}

/** What `useReveal` hands to the frame and to the effect. */
export interface RevealState {
  rootRef: React.RefObject<HTMLDivElement | null>
  image: HTMLImageElement | null
  /** Content box in CSS px. */
  size: { width: number; height: number }
  /** Where the effect is, 0 to 1. Under reduced motion this is the still frame until done. */
  t: number
  /** The plain image is showing (or fading in). */
  done: boolean
  status: RevealStatus
  /** The host blocks canvas reads: the plain image shows instead of the effect. */
  cors: boolean
  failed: boolean
  /** The image is decoded and the effect may draw. */
  ready: boolean
  reducedMotion: boolean
  forcedColors: boolean
  /** On screen and in a visible tab. Draw only while true. */
  active: boolean
  ratio: number | undefined
  retry: () => void
}

/* -------------------------------------------------------------------------------------------------
 * Math
 * -----------------------------------------------------------------------------------------------*/

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** The kit's out curve, `cubic-bezier(0.23, 1, 0.32, 1)`, close enough for frame math. */
export const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 4

/** `"16:9"`, `"3/2"` or a number to a number. */
export function parseRevealAspect(value: RevealAspectRatio | undefined): number | undefined {
  if (value === undefined) return undefined
  if (typeof value === "number") return value > 0 ? value : undefined
  const [w, h] = value.split(/[:/]/).map(Number)
  return w && h ? w / h : undefined
}

/**
 * Splits `t` into stages of the given relative lengths. Returns the stage index and how far
 * through it `t` is, 0 to 1. Discrete stages read as intentional steps, not as a blur.
 */
export function stageAt(t: number, weights: readonly number[]) {
  const total = weights.reduce((a, b) => a + b, 0) || 1
  let start = 0
  const v = clamp01(t) * total
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i] ?? 0
    if (v < start + w || i === weights.length - 1) {
      return { index: i, local: w > 0 ? clamp01((v - start) / w) : 1 }
    }
    start += w
  }
  return { index: weights.length - 1, local: 1 }
}

/**
 * Which of ink and paper is the light tone. Light areas of the photo take the lighter color in
 * both themes, so a picture keeps its values whether the paper is white or the dark canvas.
 */
export function toneOrder(ink: EffectRGBA, paper: EffectRGBA) {
  const luma = ([r, g, b]: EffectRGBA) => 0.2126 * r + 0.7152 * g + 0.0722 * b
  const paperIsLight = luma(paper) >= luma(ink)
  return {
    paperIsLight,
    light: paperIsLight ? paper : ink,
    dark: paperIsLight ? ink : paper,
  }
}

/** Small seeded PRNG (mulberry32): the same sequence on every machine. */
export function seededRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let r = a
    r = Math.imul(r ^ (r >>> 15), r | 1)
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

export type RevealOrder = "random" | "bayer" | "rows" | "diagonal" | "center"

function bayerValue(x: number, y: number, n: number) {
  let v = 0
  const bits = Math.log2(n)
  for (let k = 0; k < bits; k++) {
    const xb = (x >> k) & 1
    const yb = (y >> k) & 1
    v |= (((xb ^ yb) << 1) | yb) << (2 * (bits - 1 - k))
  }
  return v
}

/**
 * When each cell of a `cols x rows` grid arrives, as ranks spread evenly over 0 to 1 (no two
 * cells share a rank). `bayer` scatters arrivals so every region fills at the same pace; `rows`
 * runs in reading order and mirrors for right to left.
 */
export function revealOrder(
  cols: number,
  rows: number,
  order: RevealOrder = "random",
  { seed = 1, rtl = false }: { seed?: number; rtl?: boolean } = {},
): Float32Array {
  const count = cols * rows
  const score = new Float64Array(count)
  const random = seededRandom(seed)
  const n = Math.max(cols, rows) <= 2 ? 2 : Math.max(cols, rows) <= 4 ? 4 : 8
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x
      const lx = rtl ? cols - 1 - x : x
      const jitter = random() * 1e-3
      if (order === "bayer") score[i] = bayerValue(x % n, y % n, n) + jitter
      else if (order === "rows") score[i] = y * cols + lx
      else if (order === "diagonal") score[i] = lx + y + jitter
      else if (order === "center") {
        score[i] = Math.hypot(x + 0.5 - cols / 2, (y + 0.5 - rows / 2) * (cols / rows)) + jitter
      } else score[i] = random()
    }
  }
  const indices = Array.from({ length: count }, (_, i) => i)
  indices.sort((a, b) => (score[a] ?? 0) - (score[b] ?? 0) || a - b)
  const out = new Float32Array(count)
  indices.forEach((cell, rank) => {
    out[cell] = count > 1 ? rank / (count - 1) : 0
  })
  return out
}

/**
 * A seeded shuffle of `count` slots where as few items as possible stay home, so a mosaic
 * visibly moves. Returns `slot[i]`, the starting slot of the item whose home is `i`.
 */
export function shuffledSlots(count: number, seed = 1): Int32Array {
  const random = seededRandom(seed)
  const slots = Int32Array.from({ length: count }, (_, i) => i)
  // Sattolo's algorithm: a single cycle, so no item starts in its own slot.
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * i)
    const tmp = slots[i] as number
    slots[i] = slots[j] as number
    slots[j] = tmp
  }
  return slots
}

/**
 * Block size (width, height) of every pixel after each interlace pass. `adam7` follows the
 * PNG passes (8 x 8, 4 x 8, 4 x 4, 2 x 4, 2 x 2, 1 x 2, 1 x 1); `lines` is the classic every
 * 8th, 4th, 2nd, then every line.
 */
export function interlacePasses(
  pattern: "adam7" | "lines",
): readonly (readonly [number, number])[] {
  return pattern === "lines" ? LINES : ADAM7
}

const ADAM7 = [
  [8, 8],
  [4, 8],
  [4, 4],
  [2, 4],
  [2, 2],
  [1, 2],
  [1, 1],
] as const
const LINES = [
  [1, 8],
  [1, 4],
  [1, 2],
  [1, 1],
] as const

/** Draws an image like `object-fit: cover` into a rectangle of a canvas. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const iw = image.naturalWidth || image.width
  const ih = image.naturalHeight || image.height
  if (!iw || !ih || dw <= 0 || dh <= 0) return
  const r = coverRect(iw, ih, dw, dh)
  ctx.drawImage(image, r.x, r.y, r.w, r.h, dx, dy, dw, dh)
}

/**
 * Downloads an image and reports real byte progress, 0 to 1, or `null` when the server sends no
 * length. Resolves to an object URL (revoke it when done). Rejects on a network error, a non 2xx
 * status or an abort. `bytesPerSecond` paces the real bytes like a slow connection, for demos.
 */
export async function fetchImageWithProgress(
  url: string,
  {
    onProgress,
    signal,
    bytesPerSecond,
  }: {
    onProgress?: (progress: number | null) => void
    signal?: AbortSignal
    bytesPerSecond?: number
  } = {},
): Promise<string> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`The image request failed with ${response.status}.`)
  const total = Number(response.headers.get("content-length")) || 0
  const type = response.headers.get("content-type") ?? "image/jpeg"
  if (!response.body) {
    const blob = await response.blob()
    onProgress?.(1)
    return URL.createObjectURL(blob)
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  onProgress?.(total ? 0 : null)
  const SLICE = 8192
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    // Report in small slices so a pacing demo moves line by line, not in 64 KB jumps.
    for (let at = 0; at < value.byteLength; at += SLICE) {
      const part = value.subarray(at, Math.min(value.byteLength, at + SLICE))
      chunks.push(part)
      received += part.byteLength
      if (bytesPerSecond) {
        await new Promise((resolve) =>
          setTimeout(resolve, (part.byteLength / bytesPerSecond) * 1000),
        )
        if (signal?.aborted) throw new DOMException("The download was stopped.", "AbortError")
      }
      onProgress?.(total ? Math.min(1, received / total) : null)
    }
  }
  onProgress?.(1)
  return URL.createObjectURL(new Blob(chunks as BlobPart[], { type }))
}

/* -------------------------------------------------------------------------------------------------
 * RevealFrame
 * -----------------------------------------------------------------------------------------------*/

/** A hairline inside the frame so a dark paper never melts into a dark page. */
const HAIRLINE =
  "pointer-events-none absolute inset-0 z-[2] rounded-[inherit] shadow-[inset_0_0_0_1px_var(--chatcn-alpha-400)] forced-colors:outline-solid forced-colors:outline-1"

/**
 * Classes for an effect layer (a canvas or a DOM grid). It fades in over 150 ms with its first
 * drawn frame and, once the image is fully over it, hides without a transition.
 */
export function revealLayerClass(state: RevealState, drawn: boolean, className?: string) {
  const show = drawn && state.ready && !state.cors
  return cn(
    "pointer-events-none absolute inset-0 size-full [image-rendering:pixelated] forced-colors:hidden",
    "ease-chatcn-out transition-opacity",
    show && !state.done && "opacity-100 duration-150",
    show && state.done && "opacity-100 duration-0",
    !show && "opacity-0 duration-0",
    className,
  )
}

interface RevealFrameProps
  extends Omit<React.ComponentProps<"div">, "children">,
    Pick<
      RevealBaseProps,
      "src" | "alt" | "width" | "height" | "paper" | "announcement" | "errorText" | "retryLabel"
    > {
  /** `data-slot` of the root, the component name. */
  slot: string
  state: RevealState
  imgClassName?: string
  imgStyle?: React.CSSProperties
  /** Show the real image before the reveal ends, for reveals that mask it (scan). */
  imageVisible?: boolean
  /** Effect layers, painted under the image. */
  children?: React.ReactNode
}

function RevealFrame({
  slot,
  state,
  src,
  alt,
  width,
  height,
  paper,
  announcement,
  errorText = "The image did not load. Check the link, then reload it.",
  retryLabel = "Reload image",
  imgClassName,
  imgStyle,
  imageVisible,
  className,
  style,
  children,
  ...props
}: RevealFrameProps) {
  const { status, done, cors, failed } = state
  const showImage = imageVisible ?? (done || cors)
  const said = announcement === false ? "" : (announcement ?? `Image ready: ${alt}`)

  return (
    <div
      ref={state.rootRef}
      data-slot={slot}
      data-status={status}
      aria-busy={status === "loading" || status === "revealing" ? true : undefined}
      className={cn("group/effect relative isolate overflow-hidden", className)}
      style={{
        aspectRatio: state.ratio,
        backgroundColor: paper ?? "var(--chatcn-bg)",
        ...style,
      }}
      {...props}
    >
      {children}
      {failed || !src ? null : (
        <img
          key={cors ? "plain" : "cors"}
          src={src}
          alt={alt}
          width={width}
          height={height}
          crossOrigin={cors ? undefined : "anonymous"}
          decoding="async"
          draggable={false}
          data-slot={`${slot}-image`}
          className={cn(
            "absolute inset-0 z-[1] size-full object-cover select-none",
            "ease-chatcn-out transition-opacity duration-200",
            showImage ? "opacity-100" : "opacity-0",
            "forced-colors:opacity-100",
            imgClassName,
          )}
          style={imgStyle}
        />
      )}
      <span aria-hidden data-slot={`${slot}-hairline`} className={HAIRLINE} />
      {!src && !failed ? <span role="img" aria-label={alt} className="absolute inset-0" /> : null}
      {failed ? (
        <div
          data-slot={`${slot}-error`}
          className="text-chatcn-fg-subtle chatcn-text-13 absolute inset-0 z-[3] flex flex-col items-center justify-center gap-3 p-4 text-center"
        >
          <ImageOffIcon aria-hidden className="size-5 shrink-0" />
          <span role="img" aria-label={alt} className="sr-only" />
          <span className="max-w-56 text-pretty">{errorText}</span>
          <Button variant="outline" size="xs" onClick={state.retry}>
            <RotateCcwIcon aria-hidden />
            {retryLabel}
          </Button>
        </div>
      ) : null}
      <span role="status" data-slot={`${slot}-announcer`} className="sr-only">
        {done && !failed ? said : ""}
      </span>
    </div>
  )
}

export type { RevealFrameProps }
export { RevealFrame }
