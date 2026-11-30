import * as React from "react"
import {
  CONTRAST_MORE,
  type EffectRGBA,
  FORCED_COLORS,
  matchesMedia,
  subscribeMedia,
} from "~/lib/chatcn-pro-effects"

export type ThemeColorInput = string | EffectRGBA

const BLACK: EffectRGBA = [0, 0, 0, 1]
const WHITE: EffectRGBA = [1, 1, 1, 1]

/* -------------------------------------------------------------------------------------------------
 * Resolution
 * -----------------------------------------------------------------------------------------------*/

let paintCtx: CanvasRenderingContext2D | null | undefined
const byComputed = new Map<string, EffectRGBA>()

function painter() {
  if (paintCtx !== undefined) return paintCtx
  const canvas = document.createElement("canvas")
  canvas.width = 1
  canvas.height = 1
  paintCtx = canvas.getContext("2d", { willReadFrequently: true })
  return paintCtx
}

function paint(computed: string): EffectRGBA {
  const cached = byComputed.get(computed)
  if (cached) return cached
  const ctx = painter()
  if (!ctx) return BLACK
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = "#000"
  ctx.fillStyle = computed
  ctx.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 255] = ctx.getImageData(0, 0, 1, 1).data
  const rgba: EffectRGBA = [r / 255, g / 255, b / 255, a / 255]
  if (byComputed.size > 256) byComputed.clear()
  byComputed.set(computed, rgba)
  return rgba
}

/**
 * Resolves any CSS color (`var(--chatcn-fg)`, `oklch(...)`, `currentColor`, a name) to RGBA in
 * the context of `scope`, so scoped variables and preview themes apply. Falls back to black.
 */
export function resolveThemeColor(color: ThemeColorInput, scope?: Element | null): EffectRGBA {
  if (typeof color !== "string") return color
  if (typeof document === "undefined") return BLACK
  const host = scope?.isConnected ? scope : document.body
  if (!host) return BLACK
  const probe = document.createElement("span")
  probe.setAttribute("aria-hidden", "true")
  probe.style.display = "none"
  probe.style.color = color
  host.appendChild(probe)
  const computed = getComputedStyle(probe).color
  probe.remove()
  return paint(computed)
}

/** Relative luminance of an RGBA color, for picking the darker of two. */
export function colorLuminance([r, g, b]: EffectRGBA) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/* -------------------------------------------------------------------------------------------------
 * Theme changes
 * -----------------------------------------------------------------------------------------------*/

const themeListeners = new Set<() => void>()
let teardown: (() => void) | null = null
let pending = 0

function notify() {
  if (pending) return
  // Batch: a theme switch flips several attributes at once; every effect re-resolves once.
  pending = requestAnimationFrame(() => {
    pending = 0
    for (const listener of themeListeners) listener()
  })
}

function startWatching() {
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, { attributes: true })
  if (document.body) observer.observe(document.body, { attributes: true })
  observer.observe(document.head, { childList: true })
  const media = ["(prefers-color-scheme: dark)", CONTRAST_MORE, FORCED_COLORS].map((query) =>
    subscribeMedia(query, notify),
  )
  return () => {
    observer.disconnect()
    for (const off of media) off()
    if (pending) cancelAnimationFrame(pending)
    pending = 0
  }
}

/**
 * Calls `callback` (batched to one frame) whenever the page theme may have changed. Returns the
 * unsubscribe function.
 */
export function subscribeTheme(callback: () => void) {
  if (typeof document === "undefined") return () => {}
  themeListeners.add(callback)
  if (!teardown) teardown = startWatching()
  return () => {
    themeListeners.delete(callback)
    if (themeListeners.size === 0 && teardown) {
      teardown()
      teardown = null
    }
  }
}

/* -------------------------------------------------------------------------------------------------
 * Hooks
 * -----------------------------------------------------------------------------------------------*/

const useIsoLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect

function same(a: EffectRGBA, b: EffectRGBA) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]
}

/** True under `prefers-contrast: more`. */
export function usePrefersContrastMore() {
  return useMedia(CONTRAST_MORE)
}

/** True under `forced-colors: active`. Effects hide and show the plain content. */
export function useForcedColors() {
  return useMedia(FORCED_COLORS)
}

function useMedia(query: string) {
  return React.useSyncExternalStore(
    (onChange) => subscribeMedia(query, onChange),
    () => matchesMedia(query),
    () => false,
  )
}

/** One color, resolved where `ref` sits and kept in step with the theme. */
export function useThemeColor(
  color: ThemeColorInput,
  ref?: React.RefObject<Element | null>,
): EffectRGBA {
  return useEffectColors({ ink: color, paper: color }, ref).ink
}

export interface EffectColorsInput {
  /** Marks: dots, dither pixels, glyphs. Default `var(--chatcn-fg)`. */
  ink?: ThemeColorInput
  /** The ground. Default `var(--chatcn-bg)`. Pass `transparent` to let the surface show. */
  paper?: ThemeColorInput
}

export interface EffectColors {
  ink: EffectRGBA
  paper: EffectRGBA
  /** True under `prefers-contrast: more`, where the pair snaps to the text and canvas tokens. */
  contrastMore: boolean
  /** 0 until the first resolve, then bumps on every theme change. Redraw when it moves. */
  version: number
}

/**
 * Ink and paper for an effect. Under `prefers-contrast: more` both snap to `--chatcn-fg` and
 * `--chatcn-bg` (whichever is nearer each one), so there are no mid tones; a transparent paper
 * stays transparent.
 */
export function useEffectColors(
  { ink = "var(--chatcn-fg)", paper = "var(--chatcn-bg)" }: EffectColorsInput,
  ref?: React.RefObject<Element | null>,
): EffectColors {
  const contrastMore = usePrefersContrastMore()
  const [state, setState] = React.useState<EffectColors>(() => ({
    ink: typeof ink === "string" ? BLACK : ink,
    paper: typeof paper === "string" ? WHITE : paper,
    contrastMore,
    version: 0,
  }))
  const inkKey = typeof ink === "string" ? ink : ink.join(",")
  const paperKey = typeof paper === "string" ? paper : paper.join(",")

  useIsoLayoutEffect(() => {
    const resolve = () => {
      const scope = ref?.current ?? null
      let nextInk = resolveThemeColor(ink, scope)
      let nextPaper = resolveThemeColor(paper, scope)
      if (contrastMore) {
        const fg = resolveThemeColor("var(--chatcn-fg, CanvasText)", scope)
        const bg = resolveThemeColor("var(--chatcn-bg, Canvas)", scope)
        const fgL = colorLuminance(fg)
        const bgL = colorLuminance(bg)
        const nearest = (c: EffectRGBA) =>
          Math.abs(colorLuminance(c) - fgL) <= Math.abs(colorLuminance(c) - bgL) ? fg : bg
        const inkPure = nearest(nextInk)
        // Keep ink and paper apart even when both were nearer the same end.
        const paperPure = inkPure === fg ? bg : fg
        nextInk = inkPure
        nextPaper = nextPaper[3] === 0 ? nextPaper : paperPure
      }
      setState((prev) =>
        prev.version > 0 &&
        same(prev.ink, nextInk) &&
        same(prev.paper, nextPaper) &&
        prev.contrastMore === contrastMore
          ? prev
          : { ink: nextInk, paper: nextPaper, contrastMore, version: prev.version + 1 },
      )
    }
    resolve()
    return subscribeTheme(resolve)
  }, [inkKey, paperKey, contrastMore, ref])

  return state
}
