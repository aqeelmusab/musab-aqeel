import { gsap } from 'gsap'

export interface SpringConfig {
  readonly stiffness: number
  readonly damping: number
  /** Defaults to 1. */
  readonly mass?: number
  /** Speed (units/s) under which the spring may settle. Defaults to 0.01. */
  readonly restSpeed?: number
  /** Distance to target under which the spring may settle. Defaults to 0.001. */
  readonly restDelta?: number
}

export interface SpringState {
  readonly value: number
  readonly velocity: number
}

type SpringListener = (value: number) => void

/** Half-width of the band around `zeta = 1` treated as critically damped. */
const CRITICAL_BAND = 1e-4
const DEFAULT_REST_SPEED = 0.01
const DEFAULT_REST_DELTA = 0.001
/** Longest step a single slow frame may advance a spring by. */
const MAX_STEP_SECONDS = 0.064
/** A gap this long means the tab was hidden or the machine slept. */
const STALL_SECONDS = 0.5

/**
 * Advances a damped harmonic oscillator by `dtSeconds` using the closed-form
 * solution of `m·x'' + c·x' + k·x = 0`, with `x` the offset from `target`.
 *
 * Being exact, it is frame-rate independent: one 16 ms step lands on the same
 * state as four 4 ms steps.
 */
export function stepSpringAnalytical(
  current: number,
  target: number,
  velocity: number,
  dtSeconds: number,
  config: SpringConfig,
): SpringState {
  const { stiffness, damping, mass = 1 } = config
  const offset = current - target
  const naturalFreq = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))

  if (zeta < 1 - CRITICAL_BAND) {
    const decay = zeta * naturalFreq
    const dampedFreq = naturalFreq * Math.sqrt(1 - zeta * zeta)
    const envelope = Math.exp(-decay * dtSeconds)
    const cos = Math.cos(dampedFreq * dtSeconds)
    const sin = Math.sin(dampedFreq * dtSeconds)
    const b = (velocity + decay * offset) / dampedFreq

    return {
      value: target + envelope * (offset * cos + b * sin),
      velocity:
        envelope *
        ((b * dampedFreq - decay * offset) * cos -
          (offset * dampedFreq + decay * b) * sin),
    }
  }

  if (zeta > 1 + CRITICAL_BAND) {
    const decay = zeta * naturalFreq
    const spread = naturalFreq * Math.sqrt(zeta * zeta - 1)
    const slowRoot = -decay + spread
    const fastRoot = -decay - spread
    const fast = (velocity - slowRoot * offset) / (fastRoot - slowRoot)
    const slow = offset - fast
    const slowTerm = slow * Math.exp(slowRoot * dtSeconds)
    const fastTerm = fast * Math.exp(fastRoot * dtSeconds)

    return {
      value: target + slowTerm + fastTerm,
      velocity: slowRoot * slowTerm + fastRoot * fastTerm,
    }
  }

  const envelope = Math.exp(-naturalFreq * dtSeconds)
  const b = velocity + naturalFreq * offset

  return {
    value: target + envelope * (offset + b * dtSeconds),
    velocity: envelope * (velocity - naturalFreq * b * dtSeconds),
  }
}

const activeSprings = new Set<SpringValue>()

// One shared ticker callback drives every moving spring. It is attached only
// while something is moving, so idle springs cost nothing per frame.
function tick() {
  const now = performance.now()

  for (const spring of activeSprings) {
    spring.advance(now)
  }
}

function activate(spring: SpringValue) {
  if (activeSprings.size === 0) {
    gsap.ticker.add(tick)
  }
  activeSprings.add(spring)
}

function deactivate(spring: SpringValue) {
  if (activeSprings.delete(spring) && activeSprings.size === 0) {
    gsap.ticker.remove(tick)
  }
}

interface Flight {
  readonly target: number
  readonly config: SpringConfig
}

/**
 * A number that springs towards its target outside React. Subscribers receive
 * every new value and typically write it straight to the DOM.
 */
export class SpringValue {
  private value: number
  private velocity = 0
  private flight: Flight
  /** Set by `set()`, taken up once the current frame has been stepped. */
  private nextFlight: Flight | null = null
  /** Time of the last tick, or null while at rest. */
  private lastTime: number | null = null
  private readonly baseConfig: SpringConfig
  private readonly listeners = new Set<SpringListener>()
  private destroyed = false

  constructor(initial: number, config: SpringConfig) {
    this.value = initial
    this.baseConfig = config
    this.flight = { target: initial, config }
  }

  get(): number {
    return this.value
  }

  getVelocity(): number {
    return this.velocity
  }

  isActive(): boolean {
    return activeSprings.has(this)
  }

  /**
   * Retargets the spring, keeping its velocity if it is already moving.
   * `configOverride` is merged over the base config for this flight only.
   */
  set(target: number, configOverride?: SpringConfig): void {
    if (this.destroyed) return

    const heading = this.nextFlight ?? this.flight
    if (target === heading.target && !configOverride) return

    this.nextFlight = {
      target,
      config: configOverride
        ? { ...this.baseConfig, ...configOverride }
        : this.baseConfig,
    }
    activate(this)
  }

  /** Snaps to `value` with no motion. */
  jump(value: number): void {
    if (this.destroyed) return

    this.nextFlight = null
    this.flight = { target: value, config: this.baseConfig }
    this.settle()
    this.stop()
    this.emit()
  }

  /** Runs `listener` on every change. Does not fire immediately. */
  subscribe(listener: SpringListener): () => void {
    if (!this.destroyed) this.listeners.add(listener)

    return () => {
      this.listeners.delete(listener)
    }
  }

  destroy(): void {
    this.destroyed = true
    this.stop()
    this.listeners.clear()
  }

  /** @internal Called by the shared ticker. */
  advance(now: number): void {
    const previous = this.value
    const elapsed = this.lastTime === null ? 0 : (now - this.lastTime) / 1000
    this.lastTime = now

    // GSAP's lag smoothing is off site-wide (Lenis needs real time), so a
    // resumed tab reports the whole gap as one frame.
    if (elapsed >= STALL_SECONDS) {
      this.takeNextFlight()
      this.settle()
    } else {
      if (elapsed > 0) this.step(Math.min(elapsed, MAX_STEP_SECONDS))
      // Only now, so the frame that just elapsed played out on the old target.
      this.takeNextFlight()
    }

    if (this.value === this.flight.target && this.velocity === 0) this.stop()
    if (this.value !== previous) this.emit()
  }

  private takeNextFlight(): void {
    if (!this.nextFlight) return
    this.flight = this.nextFlight
    this.nextFlight = null
  }

  private step(dtSeconds: number): void {
    const { target, config } = this.flight
    const next = stepSpringAnalytical(
      this.value,
      target,
      this.velocity,
      dtSeconds,
      config,
    )
    this.value = next.value
    this.velocity = next.velocity

    const { restSpeed = DEFAULT_REST_SPEED, restDelta = DEFAULT_REST_DELTA } =
      config
    const atRest =
      Math.abs(this.velocity) <= restSpeed &&
      Math.abs(target - this.value) <= restDelta

    if (atRest) this.settle()
  }

  private settle(): void {
    this.value = this.flight.target
    this.velocity = 0
  }

  private stop(): void {
    this.lastTime = null
    deactivate(this)
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.value)
    }
  }
}

export function createSpringValue(
  initial: number,
  config: SpringConfig,
): SpringValue {
  return new SpringValue(initial, config)
}
