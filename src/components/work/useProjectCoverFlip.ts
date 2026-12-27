'use client'

import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import type Lenis from 'lenis'
import { type RefObject, useLayoutEffect } from 'react'

import { useLenisRef } from '@/lib/contexts/LenisContext'
import { usePrefersReducedMotion } from '@/lib/hooks/usePrefersReducedMotion'
import { duration, easeFn } from '@/lib/motion'
import {
  consumeProjectCoverSnapshot,
  isInViewport,
  type ProjectCoverSnapshot,
  registerProjectCover,
} from '@/lib/project-cover-flip'

gsap.registerPlugin(Flip)

/**
 * Next and Lenis both send a new route to the top, but only after layout
 * effects have run. Do it first, or the cover is measured at the old offset.
 */
function scrollToRouteTop(lenis: Lenis | null) {
  if (window.location.hash) return

  if (lenis) {
    lenis.scrollTo(0, { immediate: true, force: true })
  } else {
    window.scrollTo(0, 0)
  }
}

/** True unless an ancestor is still offset, e.g. mid scroll-reveal. */
function hasSettledAncestors(el: HTMLElement): boolean {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { transform } = getComputedStyle(node)
    if (transform !== 'none' && !new DOMMatrixReadOnly(transform).isIdentity) {
      return false
    }
  }
  return true
}

function createFlip(
  snapshot: ProjectCoverSnapshot,
  cover: HTMLElement,
): gsap.core.Timeline | null {
  if (
    !hasSettledAncestors(cover) ||
    !isInViewport(cover.getBoundingClientRect())
  ) {
    return null
  }

  // Stand-in for the unmounted source. It lives on <body> because any closer
  // ancestor (`.card-wrapper` is a size container) would become the containing
  // block of `position: fixed` and skew the coordinates.
  const reference = document.createElement('div')
  reference.dataset.flipId = cover.dataset.flipId
  Object.assign(reference.style, {
    position: 'fixed',
    top: `${snapshot.rect.top}px`,
    left: `${snapshot.rect.left}px`,
    width: `${snapshot.rect.width}px`,
    height: `${snapshot.rect.height}px`,
    borderRadius: snapshot.borderRadius,
    visibility: 'hidden',
    pointerEvents: 'none',
  })
  document.body.append(reference)

  try {
    const state = Flip.getState(reference, { props: 'borderRadius' })

    // `scale: false` tweens real width/height, so `object-cover` reframes the
    // image as the aspect ratio changes instead of squashing it.
    return Flip.from(state, {
      targets: cover,
      scale: false,
      props: 'borderRadius',
      duration: duration.layout,
      ease: easeFn.layout,
      paused: true,
    })
  } finally {
    reference.remove()
  }
}

function flipFromSnapshot(
  snapshot: ProjectCoverSnapshot,
  cover: HTMLElement,
  lenis: Lenis | null,
): () => void {
  scrollToRouteTop(lenis)

  let flip = createFlip(snapshot, cover)
  const measuredScrollY = window.scrollY
  const measuredWidth = window.innerWidth

  // Start on the first tick rather than now, so the time this commit takes
  // isn't cut from the morph. By then Back/Forward has also restored the old
  // scroll offset, which moves the target and calls for a fresh measurement.
  const start = gsap.ticker.add(() => {
    if (window.scrollY !== measuredScrollY) {
      flip?.revert()
      flip = createFlip(snapshot, cover)
    }
    flip?.play()
  }, true)

  // The target box is in pixels, so a reflow mid-morph would strand it.
  const finishOnReflow = () => {
    if (window.innerWidth !== measuredWidth) flip?.progress(1)
  }
  window.addEventListener('resize', finishOnReflow)

  return () => {
    window.removeEventListener('resize', finishOnReflow)
    gsap.ticker.remove(start)
    flip?.revert()
  }
}

/**
 * Morphs a project's cover from wherever it sat on the previous route.
 *
 * `ref` should be an absolutely positioned box filling a slot that keeps its
 * own aspect ratio, so resizing it never shifts the surrounding layout.
 */
export function useProjectCoverFlip(
  slug: string,
  ref: RefObject<HTMLElement | null>,
) {
  const lenisRef = useLenisRef()
  const reducedMotion = usePrefersReducedMotion()

  useLayoutEffect(() => {
    const cover = ref.current
    if (!cover) return

    const unregister = registerProjectCover(slug, cover)
    const snapshot = reducedMotion
      ? null
      : consumeProjectCoverSnapshot(slug, cover)
    const stopFlip =
      snapshot && snapshot.sourceEl !== cover
        ? flipFromSnapshot(snapshot, cover, lenisRef.current)
        : null

    return () => {
      stopFlip?.()
      unregister()
    }
  }, [slug, ref, lenisRef, reducedMotion])
}
