import { gsap } from 'gsap'

/**
 * Holds `animation` on its first frame until the next tick, then plays it.
 *
 * GSAP starts a new animation at the time of the last tick, and lag smoothing
 * is off site-wide (Lenis needs real time). Created during a React commit, an
 * animation would therefore skip ahead by however long that commit blocked.
 *
 * Returns a function that cancels the pending start.
 */
export function playOnNextTick(animation: gsap.core.Animation): () => void {
  animation.pause()
  const start = gsap.ticker.add(() => {
    animation.play()
  }, true)

  return () => gsap.ticker.remove(start)
}
