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

const STROKE_DURATION = 0.5
const STROKE_STAGGER = 0.09
/**
 * Past this point in either timeline every stroke has visually settled. A
 * replay takes the build from here, so the logo reacts at once, and ends the
 * run-out here, once every stroke has left its window.
 */
const SETTLED = 0.85
const RUN_OUT_DURATION = 0.55
/**
 * How long the logo stays empty before building, so a replay reads as the
 * strokes running off and coming back round rather than straight through.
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
 * Plays the build, optionally running the strokes out first. Returns a
 * function that stops it.
 *
 * Each frame advances by a capped step, so when a route change blocks the main
 * thread the logo pauses and carries on instead of skipping ahead.
 */
function runTimeline(
  build: gsap.core.Timeline,
  runOut: gsap.core.Timeline | null,
) {
  const end = build.duration()
  let time = 0
  let isRunningOut = runOut !== null
  let hold = EMPTY_HOLD
  // Swaps the solid mark back for the strokes, which can then run out.
  build.time(runOut ? SETTLED : 0)

  const tick = (_time: number, delta: number) => {
    const step = Math.min(delta / 1000, MAX_FRAME_STEP)
    if (runOut && isRunningOut) {
      time = Math.min(SETTLED, time + (step * SETTLED) / RUN_OUT_DURATION)
      runOut.time(time)
      isRunningOut = time < SETTLED
      if (isRunningOut) return
      // Out of sight, every stroke goes back round to where the build starts.
      runOut.time(0)
      time = 0
    } else if (hold > 0) {
      hold -= step
      return
    } else {
      time = Math.min(end, time + step)
      if (time === end) gsap.ticker.remove(tick)
    }
    build.time(time)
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
  const runOutRef = useRef<gsap.core.Timeline | null>(null)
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
      // Moves each stroke on by its own length, in the order and direction it
      // was drawn, so it leaves through the far side of its window.
      const runOut = gsap.timeline({ paused: true })
      const exits = gsap.utils.toArray<SVGGElement>('[data-logo-exit]', mark)
      gsap.utils
        .toArray<SVGGElement>('[data-logo-piece]', mark)
        .forEach((piece, i) => {
          const { x, y } = PIECES[i] as (typeof PIECES)[number]
          const stroke = { duration: STROKE_DURATION, ease: 'expo.out' }
          timeline.fromTo(
            piece,
            { x: -x, y: -y },
            { x: 0, y: 0, ...stroke },
            i * STROKE_STAGGER,
          )
          runOut.to(exits[i] ?? null, { x, y, ...stroke }, i * STROKE_STAGGER)
        })
      timeline
        .set('[data-logo-solid]', { opacity: 1 })
        .set('[data-logo-pieces]', { opacity: 0 }, '<')
      timelineRef.current = timeline
      runOutRef.current = runOut

      return () => {
        stopRef.current?.()
        timelineRef.current = null
        runOutRef.current = null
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
      stopRef.current = runTimeline(timeline, null)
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
    const runOut = runOutRef.current
    // Anything short of the end is still running, or waiting for the intro.
    if (!timeline || !runOut || reducedMotion || timeline.progress() < 1) return
    stopRef.current = runTimeline(timeline, runOut)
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
      className="relative shrink-0 [-webkit-tap-highlight-color:transparent] before:absolute before:-inset-x-3.5 before:-inset-y-3.5"
    >
      <svg
        ref={svgRef}
        viewBox="288 446 730 365"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
        width={36}
        height={16}
        className="overflow-visible lg:h-[18px] lg:w-10"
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
                <g data-logo-exit>
                  <g data-logo-piece>
                    <use href={`#${id}-mark`} clipPath={`url(#${id}-${i})`} />
                  </g>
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
