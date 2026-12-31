'use client'

import { useGSAP } from '@gsap/react'
import { gsap } from 'gsap'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
} from 'react'
import { getBackdropLuminance } from '@/lib/backdrop-luminance'
import { useIntro } from '@/lib/contexts/IntroContext'
import { usePrefersReducedMotion } from '@/lib/hooks/usePrefersReducedMotion'

const MARK_PATH =
  'M288 446H368L475 722L585 446H659.5V779H665L801 446H874L1018 811H956L920 719H750L713 811H602V534L496 811H450L344 534V811H288ZM835 505L768 671H902Z'

/** Each stroke's clip window, and the distance it travels to fill it. */
const PIECES = [
  { points: '288,446 345,446 345,811 288,811', x: 0, y: -365 },
  {
    points: '344,446 368,446 503,794 496,811 450,811 344,534',
    x: 149,
    y: 387,
  },
  {
    points: '475,722 585,446 603,446 603,534 496,811 450,811',
    x: 150,
    y: -391,
  },
  { points: '585,446 659.5,446 659.5,811 602,811 602,490', x: 0, y: 365 },
  {
    points: '659,779 665,779 801,446 842,446 842,500 713,811 659,811',
    x: 158,
    y: -392,
  },
  { points: '835,446 874,446 1018,811 956,811 835,505', x: 161, y: 392 },
  { points: '764,671 905,671 922,719 744,719', x: -190, y: 0 },
] as const

/**
 * Rewinding starts here rather than at the end: past this point everything has
 * visually settled, so the logo would sit still before reacting.
 */
const REWIND_FROM = 0.85
const REWIND_DURATION = 0.55
/**
 * How long the logo stays empty before building. The first stroke is the last
 * to leave and the first to return, so without a pause it never seems to go.
 */
const EMPTY_HOLD = 0.15
const MAX_FRAME_STEP = 0.05

const BACKDROP_SAMPLE_INTERVAL = 0.1
const INK_DURATION = 0.3
/**
 * Black and white contrast equally at a luminance of about 0.18. The gap
 * around it stops the logo flickering over a mid-tone backdrop.
 */
const LIGHT_ABOVE = 0.21
const DARK_BELOW = 0.15

const svgStyle = {
  '--logo-ink': '0%',
  color:
    'color-mix(in oklab, var(--color-black) var(--logo-ink), var(--color-white))',
} as CSSProperties

function canHover(pointerType: string) {
  return pointerType !== 'touch' && window.matchMedia('(hover: hover)').matches
}

/**
 * Plays the build, optionally rewinding first. Returns a function that stops it.
 *
 * Each frame advances by a capped step, so when a route change blocks the main
 * thread the logo pauses and carries on instead of skipping ahead.
 */
function runTimeline(timeline: gsap.core.Timeline, rewindFirst: boolean) {
  const end = timeline.duration()
  let time = rewindFirst ? REWIND_FROM : 0
  let isRewinding = rewindFirst
  let hold = EMPTY_HOLD
  timeline.time(time)

  const tick = (_time: number, delta: number) => {
    const step = Math.min(delta / 1000, MAX_FRAME_STEP)
    if (isRewinding) {
      time = Math.max(0, time - (step * REWIND_FROM) / REWIND_DURATION)
      isRewinding = time > 0
    } else if (hold > 0) {
      hold -= step
      return
    } else {
      time = Math.min(end, time + step)
      if (time === end) gsap.ticker.remove(tick)
    }
    timeline.time(time)
  }
  gsap.ticker.add(tick)

  return () => gsap.ticker.remove(tick)
}

interface LogoProps {
  onClick?: (e: MouseEvent) => void
}

export default function Logo({ onClick: externalOnClick }: LogoProps) {
  const id = useId()
  const linkRef = useRef<HTMLAnchorElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const markRef = useRef<SVGGElement>(null)
  const timelineRef = useRef<gsap.core.Timeline | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const pointerTypeRef = useRef('')
  const { isReadyToAnimate } = useIntro()
  const reducedMotion = usePrefersReducedMotion()
  const pathname = usePathname()

  useGSAP(
    () => {
      const mark = markRef.current
      if (!mark) return

      const timeline = gsap.timeline({ paused: true })
      gsap.utils
        .toArray<SVGGElement>('[data-logo-piece]', mark)
        .forEach((piece, i) => {
          const { x, y } = PIECES[i] as (typeof PIECES)[number]
          timeline.fromTo(
            piece,
            { x: -x, y: -y },
            { x: 0, y: 0, duration: 0.5, ease: 'expo.out' },
            i * 0.09,
          )
        })
      timeline
        .fromTo(
          mark,
          { skewX: -24, scaleX: 0.72, svgOrigin: '653 811' },
          { skewX: 0, scaleX: 1, duration: 1.3, ease: 'elastic.out(1,.45)' },
          0,
        )
        .set('[data-logo-solid]', { opacity: 1 })
        .set('[data-logo-pieces]', { opacity: 0 }, '<')
      timelineRef.current = timeline

      return () => {
        stopRef.current?.()
        timelineRef.current = null
      }
    },
    { scope: markRef },
  )

  // "Has it played?" is read from the timeline, not a ref, so Strict Mode's
  // remount (which rebuilds the timeline) simply starts it again.
  useLayoutEffect(() => {
    const timeline = timelineRef.current
    const mark = markRef.current
    if (!timeline || !mark || !(isReadyToAnimate || reducedMotion)) return

    mark.style.visibility = 'visible'

    if (reducedMotion) {
      stopRef.current?.()
      timeline.progress(1)
    } else if (timeline.progress() < 1) {
      stopRef.current?.()
      stopRef.current = runTimeline(timeline, false)
    }
  }, [isReadyToAnimate, reducedMotion])

  // Sampled on a timer rather than on scroll: the backdrop also changes with
  // the theme, the header's own glass transition, the mobile menu and routes.
  useLayoutEffect(() => {
    const link = linkRef.current
    const svg = svgRef.current
    if (!link || !svg) return

    let isLight: boolean | null = null
    let lastSample = Number.NEGATIVE_INFINITY

    const sample = (time: number) => {
      if (time - lastSample < BACKDROP_SAMPLE_INTERVAL) return
      lastSample = time

      const luminance = getBackdropLuminance(link)
      if (luminance === null) return

      const next = luminance > (isLight ? DARK_BELOW : LIGHT_ABOVE)
      if (next === isLight) return

      gsap.to(svg, {
        '--logo-ink': next ? '100%' : '0%',
        duration: reducedMotion || isLight === null ? 0 : INK_DURATION,
        ease: 'power2.out',
        overwrite: true,
      })
      isLight = next
    }

    sample(gsap.ticker.time)
    gsap.ticker.add(sample)

    return () => {
      gsap.ticker.remove(sample)
      gsap.killTweensOf(svg)
    }
  }, [reducedMotion])

  const replay = useCallback(() => {
    const timeline = timelineRef.current
    // Anything short of the end is still running, or waiting for the intro.
    if (!timeline || reducedMotion || timeline.progress() < 1) return
    stopRef.current = runTimeline(timeline, true)
  }, [reducedMotion])

  const handlePointerEnter = useCallback(
    (e: PointerEvent) => {
      if (canHover(e.pointerType)) replay()
    },
    [replay],
  )

  const handleClick = useCallback(
    (e: MouseEvent) => {
      if (!canHover(pointerTypeRef.current)) replay()
      pointerTypeRef.current = ''

      if (externalOnClick) {
        externalOnClick(e)
        return
      }
      // Fallback when Logo is used outside Nav
      if (pathname === '/') {
        e.preventDefault()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },
    [pathname, externalOnClick, replay],
  )

  return (
    <Link
      ref={linkRef}
      href="/"
      onClick={handleClick}
      onPointerDown={(e) => {
        pointerTypeRef.current = e.pointerType
      }}
      onPointerEnter={handlePointerEnter}
      aria-label="Musab Aqeel - Home"
      className="relative shrink-0 [-webkit-tap-highlight-color:transparent] before:absolute before:-inset-2.5"
    >
      <svg
        ref={svgRef}
        viewBox="251.5 409.5 803 438"
        xmlns="http://www.w3.org/2000/svg"
        width={44}
        height={24}
        className="overflow-visible"
        style={svgStyle}
        fill="currentColor"
        aria-hidden="true"
      >
        <defs>
          <path
            id={`${id}-mark`}
            d={MARK_PATH}
            fillRule="evenodd"
            clipRule="evenodd"
          />
          {PIECES.map(({ points }, i) => (
            <clipPath key={points} id={`${id}-${i}`}>
              <polygon points={points} />
            </clipPath>
          ))}
        </defs>
        {/* Hidden from the server render on, so the finished logo never
            flashes before the intro has left. */}
        <g ref={markRef} data-logo-mark style={{ visibility: 'hidden' }}>
          <g data-logo-pieces>
            {PIECES.map(({ points }, i) => (
              <g key={points} clipPath={`url(#${id}-${i})`}>
                <g data-logo-piece>
                  <use href={`#${id}-mark`} clipPath={`url(#${id}-${i})`} />
                </g>
              </g>
            ))}
          </g>
          <use data-logo-solid href={`#${id}-mark`} opacity={0} />
        </g>
      </svg>
    </Link>
  )
}
