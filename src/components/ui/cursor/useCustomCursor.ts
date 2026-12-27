'use client'

import { useEffect, useRef, useState } from 'react'

import { usePrefersReducedMotion } from '@/lib/hooks/usePrefersReducedMotion'
import { createSpringValue } from '@/lib/spring'

import {
  CURSOR_RIPPLE_MS,
  type CursorState,
  cursorDotSpring,
  cursorPressSpring,
  cursorReleaseSpring,
  cursorRingSizeSpring,
  cursorRingSpring,
  getCursorRingSize,
} from './constants'

const INTERACTIVE_CURSOR_SELECTOR =
  'a, button, label, summary, [data-cursor="link"], [role="button"], [role="link"]'

const TEXT_INPUT_SELECTOR =
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), textarea, select, [contenteditable="true"]'

/**
 * Each press captures the click coordinates, the ring size, and the accent
 * flavour at the exact moment the user pressed. The ripple is pinned to
 * these frozen values so it doesn't follow the ring's lagging spring and
 * doesn't resize mid-flight if the cursor state changes.
 */
export interface CursorRipple {
  id: number
  x: number
  y: number
  size: number
  accent: boolean
}

function detectCursorState(target: Element): CursorState {
  if (target.closest('[data-cursor="project"]')) {
    return 'project'
  }

  if (target.closest(TEXT_INPUT_SELECTOR)) {
    return 'text'
  }

  if (target.closest(INTERACTIVE_CURSOR_SELECTOR)) {
    return 'link'
  }

  return 'default'
}

function isAccentState(state: CursorState): boolean {
  return state === 'link' || state === 'project'
}

export function useCustomCursor() {
  const reducedMotion = usePrefersReducedMotion()
  const dotRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const visibleRef = useRef(false)
  const hasJumpedToMouseRef = useRef(false)
  const stateRef = useRef<CursorState>('default')
  const lastPosRef = useRef({ x: 0, y: 0 })

  const [hoverState, setHoverState] = useState<CursorState>('default')
  const [visible, setVisible] = useState(false)
  const [ripples, setRipples] = useState<CursorRipple[]>([])

  useEffect(() => {
    if (reducedMotion) {
      return
    }

    const hasHover = window.matchMedia('(hover: hover)').matches
    const finePointer = window.matchMedia('(pointer: fine)').matches
    if (!hasHover || !finePointer) {
      return
    }

    const dot = dotRef.current
    const ring = ringRef.current
    if (!dot || !ring) {
      return
    }

    const rippleTimers = new Set<number>()

    document.documentElement.classList.add('custom-cursor-active')

    let scrollRaf = 0
    let rippleIdCounter = 0

    // Followers live outside React: each spring writes straight to the DOM,
    // so tracking the pointer never triggers a render.
    const { x: startX, y: startY } = lastPosRef.current
    const dotX = createSpringValue(startX, cursorDotSpring)
    const dotY = createSpringValue(startY, cursorDotSpring)
    const dotScale = createSpringValue(1, cursorReleaseSpring)
    const ringX = createSpringValue(startX, cursorRingSpring)
    const ringY = createSpringValue(startY, cursorRingSpring)
    const ringScale = createSpringValue(1, cursorReleaseSpring)
    const ringSize = createSpringValue(
      getCursorRingSize(stateRef.current),
      cursorRingSizeSpring,
    )

    const writeDot = () => {
      dot.style.transform = `translate3d(${dotX.get()}px, ${dotY.get()}px, 0) scale(${dotScale.get()})`
    }

    const writeRing = () => {
      ring.style.transform = `translate3d(${ringX.get()}px, ${ringY.get()}px, 0) scale(${ringScale.get()})`
    }

    const writeRingSize = () => {
      const size = ringSize.get()
      ring.style.width = `${size}px`
      ring.style.height = `${size}px`
      ring.style.marginLeft = `${-size / 2}px`
      ring.style.marginTop = `${-size / 2}px`
    }

    for (const spring of [dotX, dotY, dotScale]) spring.subscribe(writeDot)
    for (const spring of [ringX, ringY, ringScale]) spring.subscribe(writeRing)
    ringSize.subscribe(writeRingSize)

    writeDot()
    writeRing()
    writeRingSize()

    function setCursorState(next: CursorState) {
      if (next !== stateRef.current) {
        stateRef.current = next
        ringSize.set(getCursorRingSize(next))
        setHoverState(next)
      }
    }

    function updateStateFromPoint(clientX: number, clientY: number) {
      const element = document.elementFromPoint(clientX, clientY)

      if (!(element instanceof Element)) {
        return
      }

      setCursorState(detectCursorState(element))
    }

    const scheduleScrollSync = () => {
      if (scrollRaf) {
        return
      }

      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0

        if (!visibleRef.current) {
          return
        }

        const { x, y } = lastPosRef.current
        updateStateFromPoint(x, y)
      })
    }

    function handleMouseMove(event: MouseEvent) {
      const { clientX, clientY } = event
      lastPosRef.current = { x: clientX, y: clientY }

      // On first visibility, snap every follower to the entry point so the
      // cursor doesn't spring in from the top-left corner.
      if (!hasJumpedToMouseRef.current) {
        hasJumpedToMouseRef.current = true
        dotX.jump(clientX)
        dotY.jump(clientY)
        ringX.jump(clientX)
        ringY.jump(clientY)

        // Seed state from the element under the entry point so the first
        // frame paints with the correct ring size / color.
        updateStateFromPoint(clientX, clientY)
      } else {
        dotX.set(clientX)
        dotY.set(clientY)
        ringX.set(clientX)
        ringY.set(clientY)
      }

      if (!visibleRef.current) {
        visibleRef.current = true
        setVisible(true)
      }
    }

    function handleMouseOver(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element)) {
        return
      }

      setCursorState(detectCursorState(target))
    }

    function spawnRipple(event: MouseEvent) {
      // Skip ripples in text-input state — the cursor is hidden there, so
      // there's no ring to anchor feedback to.
      if (stateRef.current === 'text') {
        return
      }

      const id = rippleIdCounter++
      const ripple: CursorRipple = {
        id,
        x: event.clientX,
        y: event.clientY,
        size: getCursorRingSize(stateRef.current),
        accent: isAccentState(stateRef.current),
      }

      setRipples((prev) => [...prev, ripple])

      // Timer-based cleanup — doesn't rely on a tween's `onComplete` firing
      // (which can be missed if a parent unmounts or if a rapid second click
      // replaces the element before the callback lands).
      const timer = window.setTimeout(() => {
        rippleTimers.delete(timer)
        setRipples((prev) => prev.filter((r) => r.id !== id))
      }, CURSOR_RIPPLE_MS + 80)

      rippleTimers.add(timer)
    }

    function handleMouseDown(event: MouseEvent) {
      dotScale.set(0.7, cursorPressSpring)
      ringScale.set(0.86, cursorPressSpring)
      spawnRipple(event)
    }

    function handleMouseUp() {
      dotScale.set(1, cursorReleaseSpring)
      ringScale.set(1, cursorReleaseSpring)
    }

    function hideCursor() {
      visibleRef.current = false
      hasJumpedToMouseRef.current = false
      setVisible(false)
    }

    function showCursor(event: MouseEvent) {
      // `mouseenter` on the document fires when the pointer re-enters the
      // viewport. Reset the jump flag so the next mousemove re-seeds.
      hasJumpedToMouseRef.current = false
      handleMouseMove(event)
    }

    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    window.addEventListener('mouseover', handleMouseOver, { passive: true })
    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('mouseleave', hideCursor)
    document.addEventListener('mouseenter', showCursor)
    window.addEventListener('blur', hideCursor)
    window.addEventListener('scroll', scheduleScrollSync, true)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseover', handleMouseOver)
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mouseup', handleMouseUp)
      document.removeEventListener('mouseleave', hideCursor)
      document.removeEventListener('mouseenter', showCursor)
      window.removeEventListener('blur', hideCursor)
      window.removeEventListener('scroll', scheduleScrollSync, true)

      if (scrollRaf) {
        cancelAnimationFrame(scrollRaf)
      }

      // Clear any in-flight ripple cleanup timers so unmount is clean.
      for (const timer of rippleTimers) {
        window.clearTimeout(timer)
      }
      rippleTimers.clear()

      for (const spring of [
        dotX,
        dotY,
        dotScale,
        ringX,
        ringY,
        ringScale,
        ringSize,
      ]) {
        spring.destroy()
      }

      document.documentElement.classList.remove('custom-cursor-active')
    }
  }, [reducedMotion])

  const textMode = hoverState === 'text'

  return {
    dotHidden: hoverState === 'link' || textMode,
    dotRef,
    hoverState,
    reducedMotion,
    ringHidden: textMode,
    ringRef,
    ripples,
    visible,
  }
}
