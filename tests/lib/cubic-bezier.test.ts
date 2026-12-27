import { describe, expect, it } from 'vitest'

import { cubicBezier } from '@/lib/cubic-bezier'
import { ease } from '@/lib/motion'

type Curve = readonly [number, number, number, number]

const cursorUi: Curve = [0.22, 1, 0.36, 1]

/** Brute-force reference: bisect the raw Bernstein form to full precision. */
function reference([x1, y1, x2, y2]: Curve, x: number): number {
  const at = (a: number, b: number, t: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3

  let low = 0
  let high = 1
  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2
    if (at(x1, x2, mid) < x) low = mid
    else high = mid
  }

  return at(y1, y2, (low + high) / 2)
}

describe('cubicBezier', () => {
  it.each<[string, Curve]>([
    ['out', ease.out],
    ['in', ease.in],
    ['layout', ease.layout],
    ['overlayExit', ease.overlayExit],
    ['cursorUi', cursorUi],
    ['CSS ease-out', [0, 0, 0.58, 1]],
    // Zero slope mid-curve, so Newton-Raphson has to hand over to bisection.
    ['flat slope', [1, 0, 0, 1]],
    ['overshoot', [0.34, 1.56, 0.64, 1]],
  ])('matches the exact curve within 1e-6: %s', (_name, curve) => {
    const solve = cubicBezier(...curve)

    for (let i = 0; i < 1000; i++) {
      // Midpoints, since "flat slope" has a triple root at exactly x = 0.5
      // where the reference itself runs out of float64 precision.
      const x = (i + 0.5) / 1000
      expect(Math.abs(solve(x) - reference(curve, x))).toBeLessThan(1e-6)
    }
  })

  it('pins both ends and clamps progress outside [0, 1]', () => {
    const solve = cubicBezier(...ease.layout)

    expect([solve(-0.5), solve(0), solve(1), solve(1.5)]).toEqual([0, 0, 1, 1])
  })

  it('rejects control points that would make x non-monotonic', () => {
    expect(() => cubicBezier(1.2, 0, 0.5, 1)).toThrow(RangeError)
    expect(() => cubicBezier(0.2, 0, -0.1, 1)).toThrow(RangeError)
    expect(() => cubicBezier(Number.NaN, 0, 0.5, 1)).toThrow(RangeError)
  })
})
