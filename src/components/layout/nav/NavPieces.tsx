'use client'

import { gsap } from 'gsap'
import { type RefObject, useLayoutEffect, useRef, useState } from 'react'

import MagneticButton from '@/components/ui/MagneticButton'
import { CONTACT_EMAIL, CONTACT_EMAIL_HREF, SITE_NAME } from '@/lib/config'
import { duration, easeFn } from '@/lib/motion'
import { playOnNextTick } from '@/lib/play-on-next-tick'

import {
  getMobileMenuClipPath,
  MOBILE_MENU_CLOSED_RADIUS,
  MOBILE_MENU_OPEN_RADIUS,
  NAV_LINKS,
} from './constants'

interface NavActionProps {
  onNavigate: (href: string) => void
}

interface DesktopNavLinksProps extends NavActionProps {
  activeSection: string
}

interface MobileMenuProps extends DesktopNavLinksProps {
  isOpen: boolean
  menuRef: RefObject<HTMLDivElement | null>
  onExitComplete: () => void
}

function getMobileLinkColor(activeSection: string, href: string) {
  if (activeSection === href) {
    return 'var(--color-text-primary)'
  }

  if (activeSection) {
    return 'var(--color-text-tertiary)'
  }

  return 'var(--color-text-primary)'
}

export function DesktopNavLinks({
  activeSection,
  onNavigate,
}: DesktopNavLinksProps) {
  return (
    <div className="hidden items-center gap-8 lg:flex">
      {NAV_LINKS.map((link) => (
        <button
          key={link.href}
          type="button"
          onClick={() => onNavigate(link.href)}
          className="nav-link font-body text-sm font-medium tracking-wide"
          data-active={activeSection === link.href || undefined}
        >
          {link.label}
          <span className="nav-link-underline" />
        </button>
      ))}
    </div>
  )
}

export function DesktopActions({ onNavigate }: NavActionProps) {
  return (
    <div className="hidden items-center gap-4 lg:flex">
      <div
        className="flex items-center gap-2 rounded-full px-3 py-1.5"
        style={{
          backgroundColor: 'var(--color-surface-up)',
          border: '1px solid var(--color-border)',
        }}
      >
        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
          <span
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
            style={{ backgroundColor: 'var(--color-accent)' }}
          />
          <span
            className="relative inline-flex h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: 'var(--color-accent)' }}
          />
        </span>
        <span
          className="font-mono text-xs"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Available for work
        </span>
      </div>

      <MagneticButton
        className="btn-outline"
        onClick={() => onNavigate('#contact')}
      >
        Hire Me
      </MagneticButton>
    </div>
  )
}

export function MobileMenu({
  activeSection,
  isOpen,
  menuRef,
  onExitComplete,
  onNavigate,
}: MobileMenuProps) {
  const linksRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  // The circle is tweened as a plain number: GSAP can't reliably interpolate a
  // clip-path that contains `calc()`, least of all from a half-finished one.
  const clipRadiusRef = useRef({ value: MOBILE_MENU_CLOSED_RADIUS })
  const isSeededRef = useRef(false)

  // While closing, keep showing (and acting on) what was there when it was
  // last open, so the highlight doesn't jump under a collapsing overlay.
  const [content, setContent] = useState({ activeSection, onNavigate })
  if (
    isOpen &&
    (content.activeSection !== activeSection ||
      content.onNavigate !== onNavigate)
  ) {
    setContent({ activeSection, onNavigate })
  }

  useLayoutEffect(() => {
    const menu = menuRef.current
    const footer = footerRef.current
    if (!menu || !footer || !linksRef.current) return

    const links = gsap.utils.toArray<HTMLElement>(
      '[data-menu-link]',
      linksRef.current,
    )
    const clipRadius = clipRadiusRef.current

    if (!isSeededRef.current) {
      isSeededRef.current = true
      gsap.set(links, { yPercent: 110 })
      gsap.set(footer, { opacity: 0, y: 12 })
    }

    const writeClipPath = () => {
      menu.style.clipPath = getMobileMenuClipPath(clipRadius.value)
    }

    // Every tween starts from wherever the last one stopped, so reversing
    // mid-flight is seamless.
    const timeline = gsap.timeline()

    if (isOpen) {
      timeline
        .to(
          clipRadius,
          {
            value: MOBILE_MENU_OPEN_RADIUS,
            duration: duration.mobileMenuClipOpen,
            ease: easeFn.layout,
            onUpdate: writeClipPath,
          },
          0,
        )
        .to(
          links,
          { yPercent: 0, duration: 0.65, ease: easeFn.out, stagger: 0.075 },
          0.2,
        )
        .to(footer, { opacity: 1, y: 0, duration: 0.5, ease: easeFn.out }, 0.58)
    } else {
      timeline
        .to(
          clipRadius,
          {
            value: MOBILE_MENU_CLOSED_RADIUS,
            duration: duration.mobileMenuClipClose,
            ease: easeFn.overlayExit,
            onUpdate: writeClipPath,
          },
          0,
        )
        .to(
          links,
          { yPercent: 110, duration: 0.48, ease: easeFn.in, stagger: 0.05 },
          0,
        )
        .to(footer, { opacity: 0, y: 8, duration: 0.38, ease: easeFn.in }, 0.06)
        .eventCallback('onComplete', onExitComplete)
    }

    const cancelStart = playOnNextTick(timeline)

    return () => {
      cancelStart()
      timeline.kill()
    }
  }, [isOpen, menuRef, onExitComplete])

  return (
    <div
      ref={menuRef}
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
      tabIndex={-1}
      className="fixed inset-0 z-40 flex h-dvh flex-col focus:outline-none"
      style={{
        backgroundColor: 'var(--color-bg)',
        clipPath: getMobileMenuClipPath(MOBILE_MENU_CLOSED_RADIUS),
      }}
    >
      <div className="h-16 shrink-0" />

      <div ref={linksRef} className="flex flex-1 flex-col justify-center px-6">
        {NAV_LINKS.map((link) => (
          <div key={link.href} className="overflow-hidden">
            <div data-menu-link>
              <button
                type="button"
                onClick={() => content.onNavigate(link.href)}
                className="block w-full rounded-sm py-1 text-left outline-none focus-visible:ring-1 focus-visible:ring-white/20"
              >
                <span
                  className="font-display block leading-[0.9] font-bold tracking-tight uppercase transition-colors duration-200"
                  style={{
                    fontSize: 'clamp(3rem, 14vw, 5.5rem)',
                    color: getMobileLinkColor(content.activeSection, link.href),
                  }}
                >
                  {link.label}
                </span>
              </button>
            </div>
          </div>
        ))}
      </div>

      <div
        ref={footerRef}
        className="flex shrink-0 items-center justify-between px-6 pb-8"
      >
        <div className="flex flex-col gap-1.5">
          <p
            className="font-mono text-[10px] leading-none tracking-widest uppercase"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            {SITE_NAME}
          </p>
          <p
            className="font-mono text-[10px] leading-none tracking-widest uppercase"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            {CONTACT_EMAIL}
          </p>
        </div>
        <a
          href={CONTACT_EMAIL_HREF}
          className="group inline-flex items-center gap-2 rounded-xs px-4 py-2 font-mono transition-colors duration-200 outline-none focus-visible:ring-1 focus-visible:ring-white/20"
          style={{
            border: '1px solid var(--color-border)',
            fontSize: '10px',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            color: 'var(--color-text-secondary)',
          }}
        >
          Get in touch
          <span
            className="inline-block transition-transform duration-300 group-hover:translate-x-0.5"
            aria-hidden="true"
          >
            →
          </span>
        </a>
      </div>
    </div>
  )
}
