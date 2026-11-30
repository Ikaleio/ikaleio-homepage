import * as React from "react"
import {
  addFrameCallback,
  isPageVisible,
  matchesMedia,
  observeVisibility,
  onPageVisibility,
  REDUCED_MOTION,
  subscribeMedia,
} from "~/lib/chatcn-pro-effects"

/* -------------------------------------------------------------------------------------------------
 * useEffectMotion
 * -----------------------------------------------------------------------------------------------*/

export interface UseEffectMotionOptions {
  /** Controlled pause. */
  paused?: boolean
  /** Uncontrolled initial pause. Default false. */
  defaultPaused?: boolean
  onPausedChange?: (paused: boolean) => void
  /** Set false for effects that never loop; `running` then stays false. Default true. */
  loop?: boolean
}

export interface EffectMotion {
  /** True when the loop may run: motion allowed, on screen, tab visible, not paused. */
  running: boolean
  reducedMotion: boolean
  /** On screen (with a 100 px margin). */
  visible: boolean
  pageVisible: boolean
  paused: boolean
  setPaused: (paused: boolean) => void
  togglePaused: () => void
}

/** True under `prefers-reduced-motion: reduce`. */
export function useReducedMotion() {
  return React.useSyncExternalStore(
    (onChange) => subscribeMedia(REDUCED_MOTION, onChange),
    () => matchesMedia(REDUCED_MOTION),
    () => false,
  )
}

/** True while the tab is visible. */
export function usePageVisible() {
  return React.useSyncExternalStore(
    (onChange) => onPageVisibility(onChange),
    isPageVisible,
    () => true,
  )
}

/** True while `ref` is on screen, through the shared IntersectionObserver. */
export function useOnScreen(ref: React.RefObject<Element | null>) {
  const [visible, setVisible] = React.useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    return observeVisibility(el, setVisible)
  }, [ref])
  return visible
}

export function useEffectMotion(
  ref: React.RefObject<Element | null>,
  {
    paused: pausedProp,
    defaultPaused = false,
    onPausedChange,
    loop = true,
  }: UseEffectMotionOptions = {},
): EffectMotion {
  const reducedMotion = useReducedMotion()
  const pageVisible = usePageVisible()
  const visible = useOnScreen(ref)
  const [inner, setInner] = React.useState(defaultPaused)
  const paused = pausedProp ?? inner
  const callback = React.useRef(onPausedChange)
  callback.current = onPausedChange

  const setPaused = React.useCallback(
    (next: boolean) => {
      if (pausedProp === undefined) setInner(next)
      callback.current?.(next)
    },
    [pausedProp],
  )
  const togglePaused = React.useCallback(() => setPaused(!paused), [paused, setPaused])

  return {
    running: loop && !reducedMotion && visible && pageVisible && !paused,
    reducedMotion,
    visible,
    pageVisible,
    paused,
    setPaused,
    togglePaused,
  }
}

/* -------------------------------------------------------------------------------------------------
 * useFrameClock
 * -----------------------------------------------------------------------------------------------*/

export interface UseFrameClockOptions {
  /** Loop while true. Usually `useEffectMotion().running`. */
  running: boolean
  /** Frame cap. Ambient loops use 24 to 30. Default 30. */
  fps?: number
  /**
   * Time in seconds for the single frame drawn under reduced motion. Pick one that looks good
   * as a still. Default 0.
   */
  still?: number
  /** Playback speed multiplier. Default 1. */
  speed?: number
}

export interface FrameClock {
  /** Current clock time in seconds (paused time excluded). */
  time: () => number
  /** Draws the current frame right away, for example after a resize or a theme change. */
  renderNow: () => void
}

/**
 * Calls `render(timeSeconds)` from the shared frame loop while `running`, at most `fps` times a
 * second. When the loop is off (reduced motion, paused, offscreen) nothing is scheduled; call
 * `renderNow()` to redraw the held frame. Under reduced motion the held frame is at `still`.
 */
export function useFrameClock(
  render: (time: number) => void,
  { running, fps = 30, still = 0, speed = 1 }: UseFrameClockOptions,
): FrameClock {
  const reducedMotion = useReducedMotion()
  const renderRef = React.useRef(render)
  renderRef.current = render
  const elapsed = React.useRef(still)
  const speedRef = React.useRef(speed)
  speedRef.current = speed

  const time = React.useCallback(
    () => (reducedMotion ? still : elapsed.current),
    [reducedMotion, still],
  )
  const renderNow = React.useCallback(() => renderRef.current(time()), [time])

  React.useEffect(() => {
    if (!running || reducedMotion) return
    let last = -1
    return addFrameCallback((now) => {
      if (last >= 0) elapsed.current += (Math.min(now - last, 100) / 1000) * speedRef.current
      last = now
      renderRef.current(elapsed.current)
    }, fps)
  }, [running, reducedMotion, fps])

  return React.useMemo(() => ({ time, renderNow }), [time, renderNow])
}

/* -------------------------------------------------------------------------------------------------
 * useProgressDriver
 * -----------------------------------------------------------------------------------------------*/

export interface UseProgressDriverOptions {
  /** The job finished. The value runs to 1 in about 300 ms. */
  done?: boolean
  /**
   * Expected duration in ms when no progress is reported. The value then creeps toward 0.9 on
   * an exponential curve, fast at first and slower later, and never stops moving. Default 8000.
   */
  expectedMs?: number
  /** Change it to start a new job from 0. */
  resetKey?: React.Key
}

/** Highest value shown before `done`: a bar that reads 99% for 20 s is worse than one at 95%. */
const CEILING = 0.95

/**
 * Turns real progress events (0 to 1, arriving in uneven steps, or nothing at all) into a smooth
 * `t` for reveals and bars. It never goes backwards, never sits at 99, eases toward each new
 * value instead of jumping, creeps slowly through long silences, and finishes in about 300 ms
 * once `done` is set. Under reduced motion it follows the input without easing.
 */
export function useProgressDriver(
  progress: number | null | undefined,
  { done = false, expectedMs = 8000, resetKey }: UseProgressDriverOptions = {},
): number {
  const reducedMotion = useReducedMotion()
  const [t, setT] = React.useState(done ? 1 : 0)
  const state = React.useRef({ t: done ? 1 : 0, start: 0, lastChange: 0, lastInput: -1 })
  const input = React.useRef({ progress, done })
  input.current = { progress, done }

  const mountedKey = React.useRef<React.Key | undefined | null>(null)
  React.useEffect(() => {
    const now = performance.now()
    const first = mountedKey.current === null
    mountedKey.current = resetKey
    state.current = { t: input.current.done ? 1 : 0, start: now, lastChange: now, lastInput: -1 }
    // On mount `t` already holds this value: only a real reset re-renders. A feed of reveals
    // mounting at once then costs one render each, not two.
    if (!first) setT(state.current.t)
  }, [resetKey])

  const target = React.useCallback(
    (now: number) => {
      const { progress: p, done: d } = input.current
      const s = state.current
      if (d) return 1
      if (p == null || Number.isNaN(p)) {
        const elapsed = now - s.start
        return 0.9 * (1 - Math.exp(-elapsed / Math.max(500, expectedMs / 2)))
      }
      const clamped = Math.min(1, Math.max(0, p))
      if (clamped !== s.lastInput) {
        s.lastInput = clamped
        s.lastChange = now
      }
      const base = clamped * CEILING
      // A long silence creeps toward the ceiling, slowly, so the bar never looks frozen.
      const idle = Math.max(0, now - s.lastChange - 1000)
      const room = Math.min(0.05, (CEILING - base) * 0.5)
      return base + room * (1 - Math.exp(-idle / 4000))
    },
    [expectedMs],
  )

  React.useEffect(() => {
    const s = state.current
    if (reducedMotion) {
      const next = Math.max(s.t, target(performance.now()))
      s.t = next
      setT(next)
      if (done || progress != null) return
    }
    let last = -1
    const stop = addFrameCallback((now) => {
      const dt = last < 0 ? 16 : Math.min(now - last, 100)
      last = now
      const goal = target(now)
      const tau = input.current.done ? 70 : 180
      let next = s.t + (goal - s.t) * (1 - Math.exp(-dt / tau))
      if (input.current.done && 1 - next < 0.002) next = 1
      next = Math.max(s.t, Math.min(1, next))
      if (reducedMotion) next = Math.max(s.t, goal)
      // Skip sub-pixel changes: a creeping bar should not re-render 60 times a second.
      if (next - s.t > 0.0004 || (next === 1 && s.t !== 1)) {
        s.t = next
        setT(next)
      }
      if (next >= 1) stop()
    }, 60)
    return stop
  }, [progress, done, reducedMotion, target])

  return t
}
