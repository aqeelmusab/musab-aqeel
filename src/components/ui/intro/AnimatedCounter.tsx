'use client'

import { useGSAP } from '@gsap/react'
import { gsap } from 'gsap'
import { useRef } from 'react'

import { easeFn } from '@/lib/motion'
import { playOnNextTick } from '@/lib/play-on-next-tick'

gsap.registerPlugin(useGSAP)

/**
 * Counter styled to match the SplitText pattern used elsewhere on the site:
 * each character sits inside an `overflow-hidden` wrapper and its inner
 * span rises from `y: 110%` to `0%` with a staggered delay, just like the
 * headline reveals.
 *
 * Entry plays once on mount. The digit positions keep the same React keys
 * across renders, so as `value` climbs from 0 to 100 the digits update
 * their text content in place without re-triggering the entry animation.
 * A fixed three-slot width (padded with non-breaking spaces) keeps the
 * bracket frame from shifting as the number grows.
 */

interface AnimatedCounterProps {
  value: number
}

const COUNTER_PAD_CHAR = '\u00A0'
const BASE_DELAY = 0.1
const STAGGER = 0.04
const ENTRY_DURATION = 0.6

function padCounter(value: number): string {
  return String(value).padStart(3, COUNTER_PAD_CHAR)
}

export default function AnimatedCounter({ value }: AnimatedCounterProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const padded = padCounter(value)
  // Character positions are stable: React reconciles by index so the
  // digit spans update in place as `padded` changes, without remounting.
  const characters: readonly string[] = [
    '[',
    COUNTER_PAD_CHAR,
    padded[0]!,
    padded[1]!,
    padded[2]!,
    '%',
    COUNTER_PAD_CHAR,
    ']',
  ]

  useGSAP(
    () => {
      // `y: 0` drops the pixel offset GSAP reads back from the SSR transform,
      // leaving `yPercent` as the only thing moving.
      const entry = gsap.fromTo(
        '[data-counter-char]',
        { y: 0, yPercent: 110 },
        {
          yPercent: 0,
          duration: ENTRY_DURATION,
          ease: easeFn.out,
          delay: BASE_DELAY,
          stagger: STAGGER,
        },
      )
      return playOnNextTick(entry)
    },
    { scope: ref },
  )

  return (
    <span
      ref={ref}
      role="img"
      className="font-mono text-sm text-white/60 tabular-nums md:text-base"
      aria-label={`${value} percent`}
    >
      {characters.map((char, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: character slots are positionally stable so digits update in place (see file header)
          key={index}
          aria-hidden="true"
          className="inline-block overflow-hidden align-bottom"
        >
          <span
            data-counter-char
            className="inline-block"
            style={{ transform: 'translateY(110%)' }}
          >
            {char}
          </span>
        </span>
      ))}
    </span>
  )
}
