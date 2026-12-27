import type { gsap } from 'gsap'

const NEWTON_ITERATIONS = 8
const BISECTION_ITERATIONS = 60
const MIN_SLOPE = 1e-6
/**
 * Tolerance on `x`. Far below the 1e-6 we need on `y`, because on near-vertical
 * stretches a tiny error in `x` becomes a much larger one in `y`.
 */
const EPSILON = 1e-12

/**
 * CSS `cubic-bezier(x1, y1, x2, y2)` as a GSAP ease, with no plugin.
 *
 * The curve is parametric, so for a given progress `x` we first solve for the
 * curve parameter `t` (Newton-Raphson, falling back to bisection where the
 * slope is too flat to converge) and then read `y` at that `t`.
 */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): gsap.EaseFunction {
  if (!(x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1)) {
    throw new RangeError('cubicBezier: x1 and x2 must be within [0, 1]')
  }

  // Polynomial coefficients for P0 = (0, 0), P3 = (1, 1).
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx

  function solveT(x: number): number {
    let t = x

    for (let i = 0; i < NEWTON_ITERATIONS; i++) {
      const error = sampleX(t) - x
      if (Math.abs(error) < EPSILON) return t

      const slope = slopeX(t)
      if (Math.abs(slope) < MIN_SLOPE) break

      t -= error / slope
      // The cubic can have other roots outside the unit interval.
      if (t < 0 || t > 1) break
    }

    let low = 0
    let high = 1
    t = x

    for (let i = 0; i < BISECTION_ITERATIONS; i++) {
      const error = sampleX(t) - x
      if (Math.abs(error) < EPSILON) break

      if (error > 0) high = t
      else low = t

      t = (low + high) / 2
    }

    return t
  }

  return (progress) => {
    if (progress <= 0) return 0
    if (progress >= 1) return 1

    return sampleY(solveT(progress))
  }
}
