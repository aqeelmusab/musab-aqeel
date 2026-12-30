'use client'

import { useGSAP } from '@gsap/react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useEffect, useRef, useState } from 'react'
import RevealText from '@/components/ui/reveal/RevealText'
import { usePrefersReducedMotion } from '@/lib/hooks/usePrefersReducedMotion'

gsap.registerPlugin(useGSAP, ScrollTrigger)

/** Seconds for a row to travel the width of one copy of its items. */
const LOOP_SECONDS = 40

/** Seconds a row takes to glide to a stop, or back up to speed. */
const GLIDE_SECONDS = 0.6

/** Scrolling this fast (px/s) adds one extra multiple of the normal speed. */
const BOOST_VELOCITY = 800
const MAX_BOOST = 4

// Capability-level phrasing (intent over tool names) so the breadth reads
// clearly without turning into a cluttered list of every language/framework.
const CAPABILITIES = [
  'Full Stack Engineering',
  'Type-Safe Architecture',
  'Real-time Systems',
  'Scalable Databases',
  'Cloud Infrastructure',
  'Motion & Interaction',
  'Headless Commerce',
  'API Design',
  'Performance Engineering',
  'AI-Accelerated Delivery',
]

const SERVICES = [
  'Complete System Builds',
  'Architecture & Scoping',
  'Surgical Fixes & Optimization',
  'Design to Deployment',
  'SaaS Platforms',
  'E-commerce Platforms',
  'Dashboards & Internal Tools',
  'MVP to Production',
  'Technical Consulting',
]

function MarqueeItems({ items }: { items: string[] }) {
  return (
    <div className="flex shrink-0 items-center">
      {items.map((item) => (
        <span key={item} className="flex shrink-0 items-center">
          <span
            className="px-5 font-mono text-base whitespace-nowrap md:px-7 md:text-lg"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            {item}
          </span>
          <span
            className="text-[6px] md:text-[8px]"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            ◆
          </span>
        </span>
      ))}
    </div>
  )
}

function MarqueeRow({
  items,
  direction,
  paused,
}: {
  items: string[]
  direction: 'left' | 'right'
  paused: boolean
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const loopRef = useRef<gsap.core.Tween>(null)
  // Multiplied together, so scrolling can never move a paused row.
  const speedRef = useRef({ glide: 1, boost: 1 })
  const [cloneCount, setCloneCount] = useState(1)
  const reducedMotion = usePrefersReducedMotion()

  // Enough clones to fill the row even when the first copy has fully left it.
  useEffect(() => {
    const row = rowRef.current
    const track = trackRef.current
    if (!row || !track) return

    const observer = new ResizeObserver(() => {
      if (track.offsetWidth === 0) return
      setCloneCount(Math.ceil(row.offsetWidth / track.offsetWidth))
    })
    observer.observe(row)
    observer.observe(track)
    return () => observer.disconnect()
  }, [])

  const applySpeed = () => {
    const { glide, boost } = speedRef.current
    loopRef.current?.timeScale(glide * boost)
  }

  useGSAP(
    () => {
      const row = rowRef.current
      if (!row || reducedMotion) return

      const [from, to] = direction === 'left' ? [0, -100] : [-100, 0]
      const loop = gsap.fromTo(
        trackRef.current,
        { xPercent: from },
        {
          xPercent: to,
          duration: LOOP_SECONDS,
          ease: 'none',
          repeat: -1,
          // Stays on its own layer when the loop wraps, so text isn't repainted.
          force3D: true,
          paused: true,
        },
      )

      loopRef.current = loop
      applySpeed()

      const boostTo = gsap.quickTo(speedRef.current, 'boost', {
        duration: GLIDE_SECONDS,
        ease: 'power2.out',
        onUpdate: applySpeed,
      })
      ScrollTrigger.create({
        trigger: row,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: (self) => {
          const velocity = Math.abs(self.getVelocity())
          boostTo(Math.min(1 + velocity / BOOST_VELOCITY, MAX_BOOST))
        },
      })
      // A scroll that stops dead never reports a final velocity of zero.
      const settle = () => {
        boostTo(1)
      }
      ScrollTrigger.addEventListener('scrollEnd', settle)

      const observer = new IntersectionObserver(
        (entries) => {
          loop.paused(!entries.at(-1)?.isIntersecting)
        },
        { rootMargin: '100px 0px' },
      )
      observer.observe(row)
      return () => {
        observer.disconnect()
        ScrollTrigger.removeEventListener('scrollEnd', settle)
        loopRef.current = null
      }
    },
    { dependencies: [direction, reducedMotion], revertOnUpdate: true },
  )

  // Eases the speed rather than calling `pause()`, which the observer above
  // owns: the two can overlap without undoing each other.
  useGSAP(
    () => {
      gsap.to(speedRef.current, {
        glide: paused ? 0 : 1,
        duration: GLIDE_SECONDS,
        ease: 'power2.out',
        overwrite: 'auto',
        onUpdate: applySpeed,
      })
    },
    { dependencies: [paused, direction, reducedMotion] },
  )

  return (
    <div
      ref={rowRef}
      className="marquee-mask overflow-hidden select-none"
      data-marquee-row={direction}
      aria-hidden="true"
    >
      {/* Clones sit outside the track's box, so 100% is always one copy. */}
      <div ref={trackRef} className="relative w-max will-change-transform">
        <MarqueeItems items={items} />
        <div className="absolute top-0 left-full flex">
          {Array.from({ length: cloneCount }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: identical, stateless copies that never reorder.
            <MarqueeItems key={i} items={items} />
          ))}
        </div>
      </div>
    </div>
  )
}

export default function Marquee() {
  const [hovered, setHovered] = useState(false)
  const [held, setHeld] = useState(false)
  const reducedMotion = usePrefersReducedMotion()
  const paused = hovered || held

  return (
    <RevealText distort={false}>
      <section
        className="relative my-16 py-8 md:my-24 md:py-10"
        style={{
          borderTop: '1px solid var(--color-border-sub)',
          borderBottom: '1px solid var(--color-border-sub)',
        }}
        aria-label="Capabilities and services"
      >
        {/* The moving rows are hidden from assistive tech; this is their text. */}
        <ul className="sr-only">
          {[...CAPABILITIES, ...SERVICES].map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <div className="flex flex-col gap-5 md:gap-6">
          <MarqueeRow items={CAPABILITIES} direction="left" paused={paused} />
          <MarqueeRow items={SERVICES} direction="right" paused={paused} />
        </div>
        {/* Covers the rows, so a tap anywhere works and nothing can be dragged. */}
        {!reducedMotion && (
          <button
            type="button"
            aria-label="Pause moving text"
            aria-pressed={held}
            className="absolute inset-0 touch-manipulation select-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent)"
            onClick={() => setHeld((current) => !current)}
            // Touch also fires enter, but it has no hover to end the pause.
            onPointerEnter={(event) => {
              if (event.pointerType !== 'touch') setHovered(true)
            }}
            onPointerLeave={() => setHovered(false)}
          />
        )}
      </section>
    </RevealText>
  )
}
