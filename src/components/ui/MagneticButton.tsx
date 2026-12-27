'use client'

import Link from 'next/link'
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'

import { useHoverFinePointer } from '@/lib/hooks/useHoverFinePointer'
import {
  createSpringValue,
  type SpringConfig,
  type SpringValue,
} from '@/lib/spring'

const magneticSpring: SpringConfig = { stiffness: 300, damping: 20 }

const pressSpring: SpringConfig = {
  stiffness: 550,
  damping: 30,
  mass: 1,
  restSpeed: 10,
  restDelta: 0.005,
}

const PRESSED_SCALE = 0.97

interface ButtonSprings {
  x: SpringValue
  y: SpringValue
  scale: SpringValue
}

function isInternalHref(href: string | undefined): href is string {
  return typeof href === 'string' && href.startsWith('/')
}

interface MagneticButtonProps {
  children: ReactNode
  className?: string
  as?: 'button' | 'a'
  type?: 'button' | 'submit' | 'reset'
  href?: string
  onClick?: () => void
  strength?: number
  disabled?: boolean
}

export default function MagneticButton({
  children,
  className = '',
  as = 'button',
  type,
  href,
  onClick,
  strength = 0.3,
  disabled = false,
}: MagneticButtonProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const targetRef = useRef<HTMLAnchorElement & HTMLButtonElement>(null)
  const springsRef = useRef<ButtonSprings>(null)
  const [isHovered, setIsHovered] = useState(false)

  // The magnetic effect only makes sense for a fine, hover-capable pointer.
  // On touch devices a tap emulates mouse events (no matching `mouseleave`),
  // which leaves the button skewed on its own GPU layer; when the contact form
  // remounts the button, mobile browsers can leave that layer painted as a
  // ghost. Gating the transform off on touch removes the layer entirely.
  const isMagnetic = useHoverFinePointer()

  useEffect(() => {
    if (!isMagnetic) return

    const x = createSpringValue(0, magneticSpring)
    const y = createSpringValue(0, magneticSpring)
    const scale = createSpringValue(1, pressSpring)

    // Drop `transform` entirely at rest so no compositor layer lingers.
    const writePosition = () => {
      if (!wrapperRef.current) return
      const atRest = x.get() === 0 && y.get() === 0
      wrapperRef.current.style.transform = atRest
        ? ''
        : `translate(${x.get()}px, ${y.get()}px)`
    }
    const writeScale = () => {
      if (!targetRef.current) return
      targetRef.current.style.transform =
        scale.get() === 1 ? '' : `scale(${scale.get()})`
    }

    x.subscribe(writePosition)
    y.subscribe(writePosition)
    scale.subscribe(writeScale)
    springsRef.current = { x, y, scale }

    return () => {
      springsRef.current = null
      for (const spring of [x, y, scale]) {
        spring.jump(spring === scale ? 1 : 0)
        spring.destroy()
      }
    }
  }, [isMagnetic])

  function press() {
    springsRef.current?.scale.set(PRESSED_SCALE)
  }

  function release() {
    springsRef.current?.scale.set(1)
  }

  // A button that disables itself on press never receives the matching
  // keyup/pointerup, so let go of it here.
  useEffect(() => {
    if (disabled) springsRef.current?.scale.set(1)
  }, [disabled])

  function handleMouseMove(e: MouseEvent) {
    if (!wrapperRef.current) return
    const rect = wrapperRef.current.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    springsRef.current?.x.set((e.clientX - centerX) * strength)
    springsRef.current?.y.set((e.clientY - centerY) * strength)
  }

  function handleMouseLeave() {
    springsRef.current?.x.set(0)
    springsRef.current?.y.set(0)
    setIsHovered(false)
  }

  // For internal hrefs, route through next/link so navigation stays SPA and
  // prefetching works. External (or unset) hrefs fall through to a plain
  // <a>; non-anchor renders a <button>.
  const useInternalLink = as === 'a' && isInternalHref(href)
  const Tag = useInternalLink ? Link : as

  // Build props conditionally so we never pass an explicit `undefined`
  // (incompatible with exactOptionalPropertyTypes). Omitting a key is
  // equivalent to the previous `: undefined` branches at runtime.
  // No handlers when non-magnetic: nothing ever writes a transform, which
  // avoids a persistent compositor layer (the mobile remount ghost).
  const magneticProps = isMagnetic
    ? {
        onMouseEnter: () => setIsHovered(true),
        onMouseLeave: handleMouseLeave,
        ...(disabled ? {} : { onMouseMove: handleMouseMove }),
      }
    : {}

  const pressProps = isMagnetic
    ? {
        onPointerDown: (e: PointerEvent) => {
          if (e.isPrimary && e.button === 0) press()
        },
        onPointerUp: release,
        onPointerCancel: release,
        onPointerLeave: release,
        onBlur: release,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') press()
        },
        onKeyUp: (e: KeyboardEvent) => {
          if (e.key === 'Enter') release()
        },
      }
    : {}

  const isButton = as === 'button'

  return (
    <div ref={wrapperRef} {...magneticProps}>
      <Tag
        ref={targetRef}
        href={href as string}
        className={className}
        {...pressProps}
        {...(onClick ? { onClick } : {})}
        {...(isButton ? { type: type ?? 'button', disabled } : {})}
        {...(disabled ? { 'aria-disabled': true } : {})}
        {...(isHovered ? { 'data-magnetic-hover': true } : {})}
      >
        {children}
      </Tag>
    </div>
  )
}
