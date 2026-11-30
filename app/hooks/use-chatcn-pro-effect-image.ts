"use client"

/**
 * Image and size plumbing for effects that draw a picture.
 *
 * Usage
 * ```tsx
 * const { status, image, error, retry } = useEffectImage(src)   // CORS-checked, cached by URL
 * const size = useElementSize(ref)                              // CSS px, from a ResizeObserver
 * ```
 * `status` is `idle` without a `src`, then `loading`, `ready` or `error`. `error.reason` is
 * `cors` when the host sends no CORS header: show the plain `<img>` then, since the picture
 * itself is fine and only a canvas may not read it.
 */

import * as React from "react"
import { EffectImageError, loadEffectImage } from "~/lib/chatcn-pro-effects"

export type EffectImageStatus = "idle" | "loading" | "ready" | "error"

export interface EffectImageState {
  status: EffectImageStatus
  image: HTMLImageElement | null
  error: EffectImageError | null
  retry: () => void
}

export function useEffectImage(src?: string | null): EffectImageState {
  const [attempt, setAttempt] = React.useState(0)
  const key = src ? `${attempt}:${src}` : ""
  const [state, setState] = React.useState<{
    key: string
    status: EffectImageStatus
    image: HTMLImageElement | null
    error: EffectImageError | null
  }>({ key, status: src ? "loading" : "idle", image: null, error: null })
  // A new src or a retry starts over during render, so there is never a frame of stale state.
  if (state.key !== key) {
    setState({ key, status: src ? "loading" : "idle", image: null, error: null })
  }

  React.useEffect(() => {
    if (!src) return
    let alive = true
    loadEffectImage(src).then(
      (image) => {
        if (alive) setState({ key, status: "ready", image, error: null })
      },
      (error: unknown) => {
        if (!alive) return
        const e = error instanceof EffectImageError ? error : new EffectImageError("network", src)
        setState({ key, status: "error", image: null, error: e })
      },
    )
    return () => {
      alive = false
    }
  }, [src, key])

  const retry = React.useCallback(() => setAttempt((a) => a + 1), [])
  return { status: state.status, image: state.image, error: state.error, retry }
}

export interface ElementSize {
  width: number
  height: number
}

/** Content box size in CSS px, kept current by a ResizeObserver. Zero until measured. */
export function useElementSize(ref: React.RefObject<Element | null>): ElementSize {
  const [size, setSize] = React.useState<ElementSize>({ width: 0, height: 0 })
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = (width: number, height: number) =>
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    const rect = el.getBoundingClientRect()
    measure(rect.width, rect.height)
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const box = entry.contentBoxSize?.[0]
      measure(
        box ? box.inlineSize : entry.contentRect.width,
        box ? box.blockSize : entry.contentRect.height,
      )
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}
