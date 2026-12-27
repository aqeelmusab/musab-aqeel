'use client'

import { useGSAP } from '@gsap/react'
import { gsap } from 'gsap'
import { useEffect, useRef } from 'react'
import MagneticButton from '@/components/ui/MagneticButton'
import SplitText from '@/components/ui/reveal/SplitText'
import { useIntro } from '@/lib/contexts/IntroContext'
import { useLenisRef } from '@/lib/contexts/LenisContext'
import { usePrefersReducedMotion } from '@/lib/hooks/usePrefersReducedMotion'
import { duration, easeFn } from '@/lib/motion'
import { playOnNextTick } from '@/lib/play-on-next-tick'
import { scrollToHashSection } from '@/lib/scroll-navigation'

gsap.registerPlugin(useGSAP)

/** Hidden state, rendered on the server so nothing flashes before the intro. */
const fadeSeed = { opacity: 0, transform: 'translateY(12px)' } as const

export default function Hero() {
  const sectionRef = useRef<HTMLElement>(null)
  const scrollLineRef = useRef<HTMLDivElement>(null)
  const { isReadyToAnimate } = useIntro()
  const lenisRef = useLenisRef()
  const reducedMotion = usePrefersReducedMotion()

  // Each `data-hero-fade` value is that element's delay in seconds.
  useGSAP(
    () => {
      const targets = gsap.utils.toArray<HTMLElement>('[data-hero-fade]')

      // The seed hides content, so reduced motion has to reveal it explicitly.
      if (reducedMotion) {
        gsap.killTweensOf(targets)
        gsap.set(targets, { opacity: 1, clearProps: 'transform' })
        return
      }

      if (!isReadyToAnimate) return

      const fades = gsap.timeline()
      for (const target of targets) {
        fades.to(
          target,
          {
            opacity: 1,
            y: 0,
            duration: duration.base,
            ease: easeFn.out,
            clearProps: 'transform',
          },
          Number(target.dataset.heroFade),
        )
      }
      return playOnNextTick(fades)
    },
    { scope: sectionRef, dependencies: [isReadyToAnimate, reducedMotion] },
  )

  useEffect(() => {
    if (!scrollLineRef.current || !isReadyToAnimate) return

    if (reducedMotion) {
      gsap.set(scrollLineRef.current, { scaleY: 1 })
      return
    }

    const tl = gsap.to(scrollLineRef.current, {
      scaleY: 1,
      duration: 1.2,
      ease: 'power2.inOut',
      repeat: -1,
      yoyo: true,
    })
    return () => {
      tl.kill()
    }
  }, [isReadyToAnimate, reducedMotion])

  return (
    <section
      ref={sectionRef}
      aria-label="Introduction"
      className="hero relative flex flex-col px-6 pt-28 pb-16 md:px-12 md:pt-32 md:pb-24 lg:px-24"
    >
      <div
        className="pointer-events-none absolute top-1/3 right-1/4 h-200 w-200 rounded-full"
        style={{
          background:
            'radial-gradient(circle, var(--color-accent) 0%, transparent 70%)',
          opacity: 0.03,
        }}
        aria-hidden="true"
      />

      {/* Headline block */}
      <div className="relative z-10 flex max-w-300 flex-1 flex-col justify-center">
        <div className="mb-4 md:mb-6">
          <SplitText
            as="h1"
            className="font-display font-semibold tracking-tight"
            style={{ fontSize: 'var(--text-hero)', lineHeight: 1.05 }}
            trigger="load"
            delay={0.1}
          >
            Musab Aqeel.
          </SplitText>
          <SplitText
            as="h2"
            className="font-display font-semibold tracking-tight"
            style={{
              fontSize: 'var(--text-hero)',
              lineHeight: 1.05,
              color: 'var(--color-text-secondary)',
            }}
            trigger="load"
            delay={0.2}
          >
            Developer. Architect. Operator.
          </SplitText>
        </div>

        <p
          data-hero-fade="0.35"
          className="font-body mb-8 max-w-150 text-base leading-relaxed md:mb-12 md:text-lg"
          style={{
            ...fadeSeed,
            fontWeight: 300,
            color: 'var(--color-text-secondary)',
          }}
        >
          I take complete projects from zero to production, across any stack, at
          a pace most teams cannot match.
        </p>

        <div
          data-hero-fade="0.5"
          className="flex items-center gap-5"
          style={fadeSeed}
        >
          <MagneticButton
            className="btn-outline md:px-8 md:py-3.5 md:text-base"
            onClick={() =>
              scrollToHashSection(lenisRef, '#contact', { duration: 1 })
            }
          >
            Start a project
          </MagneticButton>
          <MagneticButton
            className="btn-text md:text-base"
            onClick={() =>
              scrollToHashSection(lenisRef, '#work', { duration: 1 })
            }
          >
            View work{' '}
            <span className="arrow" aria-hidden="true">
              →
            </span>
          </MagneticButton>
        </div>
      </div>

      {/* Bottom bar - social proof left, scroll indicator right */}
      <div className="relative z-10 flex items-end justify-between">
        <p
          data-hero-fade="0.7"
          className="font-mono text-[10px] tracking-widest uppercase md:text-xs"
          style={{ ...fadeSeed, color: 'var(--color-text-tertiary)' }}
        >
          Trusted by 25+ clients worldwide
        </p>

        <div
          data-hero-fade="0.85"
          className="ml-4 flex shrink-0 flex-col items-center gap-2"
          style={fadeSeed}
          aria-hidden="true"
        >
          <span
            className="font-mono text-[9px] tracking-widest uppercase md:text-[10px]"
            style={{
              color: 'var(--color-text-tertiary)',
              writingMode: 'vertical-rl',
            }}
          >
            scroll
          </span>
          <div
            className="h-6 w-px origin-top md:h-8"
            ref={scrollLineRef}
            style={{
              backgroundColor: 'var(--color-border-up)',
              transform: 'scaleY(0)',
            }}
          />
        </div>
      </div>
    </section>
  )
}
