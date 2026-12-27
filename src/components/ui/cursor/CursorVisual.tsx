'use client'

import { useGSAP } from '@gsap/react'
import { gsap } from 'gsap'
import { type RefObject, useRef, useState } from 'react'

import { easeFn } from '@/lib/motion'

import {
  CURSOR_FADE_MS,
  CURSOR_RECOLOR_MS,
  CURSOR_RIPPLE_MS,
  type CursorState,
  cursorFadeEase,
  DOT_OFFSET,
  DOT_SIZE,
  getCursorRingSize,
} from './constants'
import {
  accentRingColors,
  mixRingColors,
  neutralRingColors,
  toCssColor,
} from './ring-colors'
import type { CursorRipple } from './useCustomCursor'

gsap.registerPlugin(useGSAP)

interface CursorVisualProps {
  dotHidden: boolean
  dotRef: RefObject<HTMLDivElement | null>
  hoverState: CursorState
  ringHidden: boolean
  ringRef: RefObject<HTMLDivElement | null>
  ripples: CursorRipple[]
  visible: boolean
}

const CURSOR_FADE_S = CURSOR_FADE_MS / 1000
const CURSOR_RECOLOR_S = CURSOR_RECOLOR_MS / 1000
const CURSOR_RIPPLE_S = CURSOR_RIPPLE_MS / 1000
const LABEL_S = 0.22

const INITIAL_RING_SIZE = getCursorRingSize('default')

const isAccentState = (state: CursorState) =>
  state === 'link' || state === 'project'

function useFade(ref: RefObject<HTMLElement | null>, shown: boolean) {
  useGSAP(
    () => {
      gsap.to(ref.current, {
        opacity: shown ? 1 : 0,
        duration: CURSOR_FADE_S,
        ease: cursorFadeEase,
        overwrite: 'auto',
      })
    },
    { dependencies: [shown] },
  )
}

function useRingRecolor(ref: RefObject<HTMLElement | null>, accent: boolean) {
  const colorsRef = useRef(neutralRingColors)
  const tweenRef = useRef<gsap.core.Tween>(null)

  useGSAP(
    () => {
      const from = colorsRef.current
      const to = accent ? accentRingColors : neutralRingColors
      if (from === to) return

      const mix = { progress: 0 }

      tweenRef.current?.kill()
      tweenRef.current = gsap.to(mix, {
        progress: 1,
        duration: CURSOR_RECOLOR_S,
        ease: cursorFadeEase,
        onUpdate: () => {
          const ring = ref.current
          if (!ring) return

          const colors =
            mix.progress === 1 ? to : mixRingColors(from, to, mix.progress)
          colorsRef.current = colors
          ring.style.backgroundColor = toCssColor(colors.background)
          ring.style.borderColor = toCssColor(colors.border)
        },
      })
    },
    { dependencies: [accent] },
  )
}

/** Project label — "View", kept mounted until its exit has played. */
function ProjectLabel({ active }: { active: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [mounted, setMounted] = useState(active)

  if (active && !mounted) {
    setMounted(true)
  }

  useGSAP(
    () => {
      if (!ref.current) return

      gsap.to(ref.current, {
        ...(active
          ? { opacity: 1, y: 0, filter: 'blur(0px)' }
          : {
              opacity: 0,
              y: -3,
              filter: 'blur(2px)',
              onComplete: () => setMounted(false),
            }),
        duration: LABEL_S,
        ease: easeFn.cursorUi,
        overwrite: true,
      })
    },
    { dependencies: [active] },
  )

  if (!mounted) return null

  return (
    <span
      ref={ref}
      className="font-mono text-[10px] tracking-[0.18em] uppercase"
      style={{
        color: 'var(--color-text-primary)',
        lineHeight: 1,
        opacity: 0,
        transform: 'translateY(4px)',
        filter: 'blur(3px)',
      }}
    >
      View
    </span>
  )
}

function Ripple({ ripple }: { ripple: CursorRipple }) {
  const ref = useRef<HTMLDivElement>(null)

  useGSAP(() => {
    gsap.to(ref.current, {
      opacity: 0,
      scale: 1.9,
      duration: CURSOR_RIPPLE_S,
      ease: easeFn.cursorUi,
    })
  })

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-10000 rounded-full will-change-transform"
      style={{
        width: ripple.size,
        height: ripple.size,
        marginLeft: -(ripple.size / 2),
        marginTop: -(ripple.size / 2),
        border: ripple.accent
          ? '1px solid rgba(212, 255, 0, 0.55)'
          : '1px solid rgba(180, 180, 180, 0.75)',
        mixBlendMode: 'difference',
        opacity: 0.55,
        transform: `translate3d(${ripple.x}px, ${ripple.y}px, 0) scale(0.96)`,
      }}
    />
  )
}

export function CursorVisual({
  dotHidden,
  dotRef,
  hoverState,
  ringHidden,
  ringRef,
  ripples,
  visible,
}: CursorVisualProps) {
  useFade(dotRef, visible && !dotHidden)
  useFade(ringRef, visible && !ringHidden)
  useRingRecolor(ringRef, isAccentState(hoverState))

  // Everything animated below is seeded with constants so a re-render never
  // hands React a changed style to write over a running animation.
  return (
    <>
      {/* Dot — follows the pointer tightly; fades out on links & text
          inputs via opacity only (no scale snap). */}
      <div
        ref={dotRef}
        aria-hidden
        data-cursor-dot
        className="pointer-events-none fixed top-0 left-0 z-10000 rounded-full will-change-transform"
        style={{
          width: DOT_SIZE,
          height: DOT_SIZE,
          marginLeft: -DOT_OFFSET,
          marginTop: -DOT_OFFSET,
          backgroundColor: 'var(--color-text-primary)',
          mixBlendMode: 'difference',
          opacity: 0,
        }}
      />

      {/* Ring — loose follower, resizes and recolors per state. */}
      <div
        ref={ringRef}
        aria-hidden
        data-cursor-ring
        className="pointer-events-none fixed top-0 left-0 z-10000 flex items-center justify-center rounded-full will-change-transform"
        style={{
          width: INITIAL_RING_SIZE,
          height: INITIAL_RING_SIZE,
          marginLeft: -(INITIAL_RING_SIZE / 2),
          marginTop: -(INITIAL_RING_SIZE / 2),
          border: `1px solid ${toCssColor(neutralRingColors.border)}`,
          backgroundColor: toCssColor(neutralRingColors.background),
          mixBlendMode: 'difference',
          opacity: 0,
        }}
      >
        <ProjectLabel active={hoverState === 'project'} />
      </div>

      {/* Press ripples — each click spawns a stable ripple at the actual
          click coordinates, with size/accent frozen at press time. Ripples
          unmount themselves via the hook's cleanup timer, so rapid clicks
          stack naturally without replacing one another. */}
      {ripples.map((ripple) => (
        <Ripple key={ripple.id} ripple={ripple} />
      ))}
    </>
  )
}
