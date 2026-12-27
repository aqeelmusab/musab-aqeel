export type Rgba = readonly [r: number, g: number, b: number, a: number]

export interface RingColors {
  readonly background: Rgba
  readonly border: Rgba
}

export const neutralRingColors: RingColors = {
  background: [0, 0, 0, 0],
  border: [140, 140, 140, 0.9],
}

export const accentRingColors: RingColors = {
  background: [212, 255, 0, 0.08],
  border: [212, 255, 0, 0.28],
}

/**
 * Blends channels in linear light (squared, then rooted) and alpha linearly.
 * GSAP's own color tween blends sRGB values directly, which dips darker
 * halfway between grey and the accent.
 */
function mixRgba(from: Rgba, to: Rgba, progress: number): Rgba {
  const channel = (a: number, b: number) =>
    Math.sqrt(Math.max(0, a * a + (b * b - a * a) * progress))

  return [
    channel(from[0], to[0]),
    channel(from[1], to[1]),
    channel(from[2], to[2]),
    from[3] + (to[3] - from[3]) * progress,
  ]
}

export function mixRingColors(
  from: RingColors,
  to: RingColors,
  progress: number,
): RingColors {
  return {
    background: mixRgba(from.background, to.background, progress),
    border: mixRgba(from.border, to.border, progress),
  }
}

export function toCssColor([r, g, b, a]: Rgba): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`
}
