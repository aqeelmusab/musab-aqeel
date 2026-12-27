import { gsap } from 'gsap'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cursorDotSpring,
  cursorReleaseSpring,
  cursorRingSizeSpring,
  cursorRingSpring,
} from '@/components/ui/cursor/constants'
import {
  createSpringValue,
  type SpringConfig,
  type SpringState,
  type SpringValue,
  stepSpringAnalytical,
} from '@/lib/spring'

const magnetic: SpringConfig = { stiffness: 300, damping: 20 }
const critical: SpringConfig = { stiffness: 100, damping: 20 }

const zetaOf = ({ stiffness, damping, mass = 1 }: SpringConfig) =>
  damping / (2 * Math.sqrt(stiffness * mass))

/** Independent check: integrate the ODE numerically with RK4. */
function integrate(
  current: number,
  target: number,
  velocity: number,
  seconds: number,
  { stiffness, damping, mass = 1 }: SpringConfig,
): SpringState {
  const steps = 20_000
  const h = seconds / steps
  const accel = (x: number, v: number) =>
    (-stiffness * (x - target) - damping * v) / mass

  let x = current
  let v = velocity
  for (let i = 0; i < steps; i++) {
    const k1x = v
    const k1v = accel(x, v)
    const k2x = v + (h / 2) * k1v
    const k2v = accel(x + (h / 2) * k1x, v + (h / 2) * k1v)
    const k3x = v + (h / 2) * k2v
    const k3v = accel(x + (h / 2) * k2x, v + (h / 2) * k2v)
    const k4x = v + h * k3v
    const k4v = accel(x + h * k3x, v + h * k3v)
    x += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x)
    v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v)
  }

  return { value: x, velocity: v }
}

function simulate(hz: number, seconds: number, config: SpringConfig) {
  let state: SpringState = { value: 0, velocity: 250 }
  for (let i = 0; i < hz * seconds; i++) {
    state = stepSpringAnalytical(
      state.value,
      100,
      state.velocity,
      1 / hz,
      config,
    )
  }
  return state
}

const regimes: [string, SpringConfig][] = [
  ['under-damped (magnetic)', magnetic],
  ['under-damped (release)', cursorReleaseSpring],
  ['critically damped', critical],
  ['over-damped (dot)', cursorDotSpring],
  ['over-damped (ring)', cursorRingSpring],
  ['over-damped (ring size)', cursorRingSizeSpring],
]

describe('stepSpringAnalytical', () => {
  it('covers all three damping regimes', () => {
    expect(zetaOf(magnetic)).toBeLessThan(1)
    expect(zetaOf(cursorReleaseSpring)).toBeLessThan(1)
    expect(zetaOf(critical)).toBe(1)
    expect(zetaOf(cursorDotSpring)).toBeGreaterThan(1)
    expect(zetaOf(cursorRingSpring)).toBeGreaterThan(1)
    expect(zetaOf(cursorRingSizeSpring)).toBeGreaterThan(1)
  })

  it.each(regimes)('solves the spring equation: %s', (_name, config) => {
    const exact = stepSpringAnalytical(0, 100, -400, 0.12, config)
    const numeric = integrate(0, 100, -400, 0.12, config)

    expect(exact.value).toBeCloseTo(numeric.value, 6)
    expect(exact.velocity).toBeCloseTo(numeric.velocity, 5)
  })

  it.each(regimes)('is frame-rate independent: %s', (_name, config) => {
    const at60 = simulate(60, 0.25, config)

    for (const hz of [120, 240]) {
      const other = simulate(hz, 0.25, config)
      expect(Math.abs(other.value - at60.value)).toBeLessThan(1e-9)
      expect(Math.abs(other.velocity - at60.velocity)).toBeLessThan(1e-9)
    }
  })

  it('stays continuous across the critical-damping band', () => {
    const near = (zeta: number) =>
      stepSpringAnalytical(0, 100, 50, 0.1, {
        stiffness: 100,
        damping: 20 * zeta,
      }).value

    expect(near(1 - 1.01e-4)).toBeCloseTo(near(1), 2)
    expect(near(1 + 1.01e-4)).toBeCloseTo(near(1), 2)
  })

  it('returns the same state for a zero-length step', () => {
    for (const [, config] of regimes) {
      const { value, velocity } = stepSpringAnalytical(12, 80, 33, 0, config)
      expect(value).toBeCloseTo(12, 10)
      expect(velocity).toBeCloseTo(33, 10)
    }
  })
})

describe('SpringValue', () => {
  let now = 0
  let ticks: Set<() => void>
  let springs: SpringValue[]

  function make(initial: number, config: SpringConfig) {
    const spring = createSpringValue(initial, config)
    springs.push(spring)
    return spring
  }

  function frame(ms = 1000 / 60) {
    now += ms
    for (const callback of [...ticks]) callback()
  }

  function runToRest(spring: SpringValue) {
    let frames = 0
    while (spring.isActive()) {
      frame()
      if (++frames > 1000) throw new Error('spring never came to rest')
    }
  }

  beforeEach(() => {
    now = 1000
    ticks = new Set()
    springs = []
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(gsap.ticker, 'add').mockImplementation((callback) => {
      ticks.add(callback as () => void)
      return callback
    })
    vi.spyOn(gsap.ticker, 'remove').mockImplementation((callback) => {
      ticks.delete(callback as () => void)
    })
  })

  afterEach(() => {
    for (const spring of springs) spring.destroy()
    vi.restoreAllMocks()
  })

  it('shares one ticker callback and detaches it once everything rests', () => {
    const a = make(0, cursorDotSpring)
    const b = make(0, magnetic)
    expect(ticks.size).toBe(0)

    a.set(100)
    b.set(100)
    expect(ticks.size).toBe(1)

    runToRest(a)
    runToRest(b)
    expect([a.get(), b.get()]).toEqual([100, 100])
    expect(ticks.size).toBe(0)
  })

  it('settles in one flush after an 8s tab switch', () => {
    const spring = make(0, magnetic)
    const seen: number[] = []
    spring.subscribe((value) => seen.push(value))

    spring.set(100)
    frame()
    frame()
    seen.length = 0

    frame(8000)
    expect(seen).toEqual([100])
    expect(spring.getVelocity()).toBe(0)
    expect(ticks.size).toBe(0)
  })

  it('settles on the latest target if retargeted during the gap', () => {
    const spring = make(0, magnetic)
    spring.set(100)
    frame()

    spring.set(-50)
    frame(8000)
    expect([spring.get(), spring.getVelocity()]).toEqual([-50, 0])
    expect(ticks.size).toBe(0)
  })

  it('caps a slow frame at 64ms rather than skipping ahead', () => {
    const spring = make(0, magnetic)
    spring.set(100)
    frame()
    frame(300)

    expect(spring.get()).toBeCloseTo(
      stepSpringAnalytical(0, 100, 0, 0.064, magnetic).value,
      10,
    )
  })

  it('keeps its velocity when retargeted mid-flight', () => {
    const spring = make(0, magnetic)
    spring.set(100)
    for (let i = 0; i < 5; i++) frame()

    spring.set(0)
    frame()
    const value = spring.get()
    expect(spring.getVelocity()).toBeGreaterThan(0)

    // Reversing carries the momentum: it keeps travelling up before turning.
    frame(4)
    expect(spring.get()).toBeGreaterThan(value)

    runToRest(spring)
    expect(spring.get()).toBe(0)
  })

  it('starts from rest on the first tick, however late it comes', () => {
    const spring = make(0, magnetic)
    spring.set(100)
    frame(400)
    expect(spring.get()).toBe(0)

    frame(16)
    expect(spring.get()).toBeCloseTo(
      stepSpringAnalytical(0, 100, 0, 0.016, magnetic).value,
      10,
    )
  })

  it('plays the current frame out on the old target before retargeting', () => {
    const spring = make(0, magnetic)
    spring.set(100)
    frame()
    spring.set(-50)
    frame(10)
    frame(6)

    const first = stepSpringAnalytical(0, 100, 0, 0.01, magnetic)
    const second = stepSpringAnalytical(
      first.value,
      -50,
      first.velocity,
      0.006,
      magnetic,
    )
    expect(spring.get()).toBeCloseTo(second.value, 9)
  })

  it('applies a config override to one flight only', () => {
    const spring = make(1, magnetic)

    spring.set(0.7, cursorReleaseSpring)
    frame()
    frame(16)
    expect(spring.get()).toBeCloseTo(
      stepSpringAnalytical(1, 0.7, 0, 0.016, cursorReleaseSpring).value,
      10,
    )

    runToRest(spring)
    spring.set(1)
    frame()
    frame(16)
    expect(spring.get()).toBeCloseTo(
      stepSpringAnalytical(0.7, 1, 0, 0.016, magnetic).value,
      10,
    )
  })

  it('jump() snaps mid-flight with no residual motion', () => {
    const spring = make(0, cursorRingSpring)
    const seen: number[] = []
    spring.set(100)
    frame()
    frame()
    spring.subscribe((value) => seen.push(value))

    spring.jump(42)
    expect(seen).toEqual([42])
    expect([spring.get(), spring.getVelocity()]).toEqual([42, 0])
    expect(ticks.size).toBe(0)

    // The old target is gone too, so setting the jumped-to value is a no-op.
    spring.set(42)
    expect(ticks.size).toBe(0)
  })

  it('goes silent after destroy()', () => {
    const spring = make(0, magnetic)
    const listener = vi.fn()
    spring.subscribe(listener)
    spring.set(100)

    spring.destroy()
    expect(ticks.size).toBe(0)

    spring.set(50)
    spring.jump(50)
    expect(ticks.size).toBe(0)
    expect(listener).not.toHaveBeenCalled()
  })

  it('stops notifying a listener once it unsubscribes', () => {
    const spring = make(0, magnetic)
    const listener = vi.fn()
    const unsubscribe = spring.subscribe(listener)

    spring.set(100)
    frame()
    frame()
    unsubscribe()
    frame()
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
