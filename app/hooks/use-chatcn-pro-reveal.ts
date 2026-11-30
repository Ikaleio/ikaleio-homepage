import * as React from "react"
import { useEffectImage, useElementSize } from "~/hooks/use-chatcn-pro-effect-image"
import {
  useOnScreen,
  usePageVisible,
  useProgressDriver,
  useReducedMotion,
} from "~/hooks/use-chatcn-pro-effect-motion"
import { useForcedColors } from "~/hooks/use-chatcn-pro-theme-color"
import { addFrameCallback, imageAspect } from "~/lib/chatcn-pro-effects"
import {
  parseRevealAspect,
  type RevealAspectRatio,
  type RevealState,
  type RevealStatus,
} from "~/lib/chatcn-pro-reveal"

export interface UseRevealOptions {
  src?: string
  progress?: number | null
  revealed?: boolean
  /** Timer length in ms. */
  duration: number
  /** The `t` drawn under reduced motion while the reveal runs. Pick a frame that reads well. */
  still: number
  onRevealed?: () => void
  onStatusChange?: (status: RevealStatus) => void
  aspectRatio?: RevealAspectRatio
  width?: number
  height?: number
}

export function useReveal({
  src,
  progress,
  revealed = true,
  duration,
  still,
  onRevealed,
  onStatusChange,
  aspectRatio,
  width,
  height,
}: UseRevealOptions): RevealState {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const size = useElementSize(rootRef)
  const { status: imageStatus, image, error, retry } = useEffectImage(src)
  const reducedMotion = useReducedMotion()
  const forcedColors = useForcedColors()
  const visible = useOnScreen(rootRef)
  const pageVisible = usePageVisible()
  const active = visible && pageVisible

  const cors = error?.reason === "cors"
  const failed = imageStatus === "error" && !cors
  const ready = imageStatus === "ready" && !!image
  const timed = progress === undefined

  // A new picture (a reroll) starts over; the first src arriving during a job does not.
  const [run, setRun] = React.useState({ src, key: 0 })
  if (run.src !== src) setRun({ src, key: run.src && src ? run.key + 1 : run.key })

  // Progress mode. In timer mode the driver is told it is done, so it settles and stops.
  const driven = useProgressDriver(timed ? null : progress, {
    done: timed || (progress != null && progress >= 1),
    resetKey: run.key,
  })

  // Timer mode.
  const [timedT, setTimedT] = React.useState(0)
  const elapsed = React.useRef(0)
  const [prevRun, setPrevRun] = React.useState({ key: run.key, revealed })
  if (prevRun.key !== run.key || prevRun.revealed !== revealed) {
    setPrevRun({ key: run.key, revealed })
    if (prevRun.key !== run.key || !revealed) {
      elapsed.current = 0
      setTimedT(0)
    }
  }
  const timedDone = timedT >= 1
  React.useEffect(() => {
    if (!timed || !revealed || !ready || timedDone) return
    if (reducedMotion || forcedColors) {
      // Let the still frame paint once, then crossfade.
      const id = requestAnimationFrame(() => setTimedT(1))
      return () => cancelAnimationFrame(id)
    }
    if (!active) return
    let last = -1
    const stop = addFrameCallback((now) => {
      if (last >= 0) elapsed.current += Math.min(now - last, 50)
      last = now
      const next = Math.min(1, elapsed.current / Math.max(1, duration))
      setTimedT(next)
      if (next >= 1) stop()
    }, 60)
    return stop
  }, [timed, revealed, ready, timedDone, reducedMotion, forcedColors, active, duration])

  const raw = timed ? timedT : driven
  const done = (ready || cors) && (cors || forcedColors || raw >= 1)
  const t = done ? 1 : reducedMotion ? still : raw

  const status: RevealStatus = failed
    ? "error"
    : done
      ? "revealed"
      : !ready
        ? "loading"
        : raw > 0 && (!timed || revealed)
          ? "revealing"
          : "ready"

  const revealedRef = React.useRef(onRevealed)
  revealedRef.current = onRevealed
  const fired = React.useRef(false)
  React.useEffect(() => {
    if (!done) {
      fired.current = false
      return
    }
    if (fired.current) return
    fired.current = true
    revealedRef.current?.()
  }, [done])

  const statusRef = React.useRef(onStatusChange)
  statusRef.current = onStatusChange
  React.useEffect(() => {
    statusRef.current?.(status)
  }, [status])

  const ratio =
    parseRevealAspect(aspectRatio) ??
    (width && height ? width / height : undefined) ??
    (image ? imageAspect(image) : undefined)

  return {
    rootRef,
    image: ready ? image : null,
    size,
    t,
    done,
    status,
    cors,
    failed,
    ready,
    reducedMotion,
    forcedColors,
    active,
    ratio,
    retry,
  }
}

export type { RevealState, RevealStatus }
