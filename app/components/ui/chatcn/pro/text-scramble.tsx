"use client"

import * as React from "react"
import { useReducedMotion } from "~/hooks/use-chatcn-pro-effect-motion"
import { cn } from "~/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * TextScramble
 * -----------------------------------------------------------------------------------------------*/

const GLYPHS = {
  /** Letters and digits that sit close to the final glyph widths. */
  alnum: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
  /** Code and terminal flavor. */
  code: "<>/\\[]{}=+*^?#_$%&01",
  /** Blocks for a 1 bit, pixel look. */
  blocks: "░▒▓█▖▗▘▝▚▞",
} as const

type TextScrambleGlyphs = keyof typeof GLYPHS

interface TextScrambleProps extends Omit<React.ComponentProps<"span">, "children"> {
  /** The final text. Changing it scrambles into the new value. */
  text: string
  /** When to play. `mount` once on mount, `hover` on hover and focus, `manual` only on `playKey` change. Default `mount`. */
  trigger?: "mount" | "hover" | "manual"
  /** Change it to replay with `trigger="manual"`. */
  playKey?: unknown
  /** Ms per tick. Default 40. */
  tick?: number
  /** Ticks before the last character resolves. Default 18 (about 0.7 s). */
  ticks?: number
  /** Scramble alphabet. Default `alnum`. */
  glyphs?: TextScrambleGlyphs | string
  /** Seed so replays scramble the same way. */
  seed?: number
  /** Render element. Default `span`. */
  as?: "span" | "h1" | "h2" | "h3" | "p" | "code"
}

/**
 * A decode effect for headings and code names: characters cycle through glyphs and lock in
 * from the reading start, on a 40 ms tick. The final text sizes the element, so the scramble
 * never changes the layout, and assistive tech reads only the final text. Never use it on
 * streamed answers: text that is still arriving must stay readable.
 */
function TextScramble({
  text,
  trigger = "mount",
  playKey,
  tick = 40,
  ticks = 18,
  glyphs = "alnum",
  seed = 7,
  as = "span",
  className,
  onPointerEnter,
  onFocus,
  ...props
}: TextScrambleProps) {
  const Tag = as as React.ElementType
  const reducedMotion = useReducedMotion()
  const alphabet = glyphs in GLYPHS ? GLYPHS[glyphs as TextScrambleGlyphs] : glyphs
  const [frame, setFrame] = React.useState<string | null>(null)
  const timer = React.useRef(0)
  const textRef = React.useRef(text)
  textRef.current = text

  const play = React.useCallback(() => {
    if (reducedMotion) return
    window.clearInterval(timer.current)
    const chars = Array.from(textRef.current)
    const n = chars.length
    let s = seed >>> 0
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
    // Each character locks at its own tick, rising from the start with a little jitter.
    const lockAt = chars.map((_, i) =>
      Math.round((i / Math.max(1, n - 1)) * (ticks - 4) + 2 + rand() * 3),
    )
    let t = 0
    const step = () => {
      t++
      const out = chars
        .map((ch, i) =>
          /\s/.test(ch) || t >= (lockAt[i] ?? 0)
            ? ch
            : (alphabet[Math.floor(rand() * alphabet.length)] ?? ch),
        )
        .join("")
      if (t >= ticks + 3) {
        window.clearInterval(timer.current)
        setFrame(null)
        return
      }
      setFrame(out)
    }
    step()
    timer.current = window.setInterval(step, tick)
  }, [reducedMotion, seed, ticks, tick, alphabet])

  React.useEffect(() => {
    if (trigger === "mount" || trigger === "manual") play()
    return () => window.clearInterval(timer.current)
  }, [text, playKey])

  return (
    <Tag
      data-slot="text-scramble"
      data-scrambling={frame !== null ? "" : undefined}
      className={cn("relative inline-grid align-baseline", className)}
      onPointerEnter={(e: React.PointerEvent<HTMLElement>) => {
        if (trigger === "hover" && e.pointerType === "mouse") play()
        onPointerEnter?.(e as React.PointerEvent<HTMLSpanElement>)
      }}
      onFocus={(e: React.FocusEvent<HTMLElement>) => {
        if (trigger === "hover") play()
        onFocus?.(e as React.FocusEvent<HTMLSpanElement>)
      }}
      {...props}
    >
      {/* The final text sizes the box and is what is read and selected. */}
      <span className={cn("[grid-area:1/1]", frame !== null && "invisible")}>{text}</span>
      {frame !== null ? (
        // One cell per character, sized by the final glyph: a wide scramble glyph is clipped to
        // its cell instead of pushing its neighbors.
        <span aria-hidden className="pointer-events-none select-none [grid-area:1/1]">
          {Array.from(text).map((ch, i) =>
            /\s/.test(ch) ? (
              ch
            ) : (
              <span key={i} className="relative inline-block">
                <span className="invisible">{ch}</span>
                <span className="absolute inset-0 flex justify-center overflow-hidden">
                  {Array.from(frame)[i] ?? ch}
                </span>
              </span>
            ),
          )}
        </span>
      ) : null}
    </Tag>
  )
}

export type { TextScrambleGlyphs, TextScrambleProps }
export { TextScramble }
