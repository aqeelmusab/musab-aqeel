import { cubicBezier } from '@/lib/cubic-bezier'
import type { SpringConfig } from '@/lib/spring'

export type CursorState = 'default' | 'link' | 'project' | 'text'

export const DOT_SIZE = 6
export const DOT_OFFSET = DOT_SIZE / 2

/** Follows the real cursor tightly so the dot reads as "the" cursor. */
export const cursorDotSpring = {
  stiffness: 560,
  damping: 36,
  mass: 0.4,
} as const satisfies SpringConfig

/** Loose enough to lag and breathe, tight enough not to feel draggy. */
export const cursorRingSpring = {
  stiffness: 220,
  damping: 28,
  mass: 0.65,
} as const satisfies SpringConfig

/** Used for width/height transitions between cursor states. */
export const cursorRingSizeSpring = {
  stiffness: 360,
  damping: 28,
  mass: 0.45,
  restSpeed: 2,
  restDelta: 0.5,
} as const satisfies SpringConfig

/** Snappy press-down curve (shrink). */
export const cursorPressSpring = {
  stiffness: 620,
  damping: 22,
  mass: 0.4,
  restDelta: 0.005,
} as const satisfies SpringConfig

/** Release curve — slightly under-damped so the ring "pops" back. */
export const cursorReleaseSpring = {
  stiffness: 360,
  damping: 16,
  mass: 0.45,
  restDelta: 0.005,
} as const satisfies SpringConfig

/** Opacity fade in/out on visibility toggle. */
export const CURSOR_FADE_MS = 160

/** CSS `ease-out`, shared by the opacity fades and the ring recolor. */
export const cursorFadeEase = cubicBezier(0, 0, 0.58, 1)

/** Ring recolor between neutral and accent states. */
export const CURSOR_RECOLOR_MS = 220

/** Ripple lifetime (ms) — single-element animation on click. */
export const CURSOR_RIPPLE_MS = 520

export function getCursorRingSize(state: CursorState) {
  switch (state) {
    case 'project':
      return 64
    case 'link':
      return 44
    case 'text':
    case 'default':
      return 30
    default: {
      const exhaustiveCheck: never = state
      return exhaustiveCheck
    }
  }
}
