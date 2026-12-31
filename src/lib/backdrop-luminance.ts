const TRANSPARENT = 'rgba(0, 0, 0, 0)'
const SAMPLE_WIDTH = 11
const SAMPLE_HEIGHT = 6
const GRADIENT_LAYER =
  /,\s*(?=(?:repeating-)?(?:linear|radial|conic)-gradient|url)/
const GRADIENT_STOP =
  /((?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\))(?:\s+([\d.]+)%)?/g

let context: CanvasRenderingContext2D | null | undefined
let lastKey = ''
let lastLuminance = 0

function getContext() {
  if (context === undefined) {
    const canvas = document.createElement('canvas')
    canvas.width = SAMPLE_WIDTH
    canvas.height = SAMPLE_HEIGHT
    context = canvas.getContext('2d', { willReadFrequently: true })
    // Anti-fingerprinting modes can return noise instead of real pixels.
    if (context?.getImageData(0, 0, 1, 1).data[3] !== 0) context = null
  }
  return context
}

function getOpacity(element: Element) {
  let opacity = 1
  for (let node: Element | null = element; node; node = node.parentElement) {
    opacity *= Number(getComputedStyle(node).opacity)
  }
  return opacity
}

/** Linear gradients follow the CSS geometry; others are treated as radial. */
function createGradient(
  ctx: CanvasRenderingContext2D,
  value: string,
  { left, top, width, height }: DOMRect,
) {
  const x = left + width / 2
  const y = top + height / 2
  let gradient: CanvasGradient

  if (value.includes('linear-gradient')) {
    const angle = /\(\s*(-?[\d.]+)deg/.exec(value)?.[1]
    const side = /\(\s*to ([a-z ]+)/.exec(value)?.[1] ?? 'bottom'
    let dx = side.includes('right') ? 1 : side.includes('left') ? -1 : 0
    let dy = side.includes('bottom') ? 1 : side.includes('top') ? -1 : 0
    if (angle !== undefined) {
      const radians = (Number(angle) * Math.PI) / 180
      dx = Math.sin(radians)
      dy = -Math.cos(radians)
    } else if (dx && dy) {
      const diagonal = Math.hypot(width, height)
      dx *= height / diagonal
      dy *= width / diagonal
    }
    const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2
    gradient = ctx.createLinearGradient(
      x - dx * half,
      y - dy * half,
      x + dx * half,
      y + dy * half,
    )
  } else {
    gradient = ctx.createRadialGradient(
      x,
      y,
      0,
      x,
      y,
      Math.hypot(width, height) / 2,
    )
  }

  const stops = [...value.matchAll(GRADIENT_STOP)]
  stops.forEach(([, color, position], i) => {
    const offset = position
      ? Number(position) / 100
      : i / Math.max(1, stops.length - 1)
    gradient.addColorStop(Math.min(1, offset), color as string)
  })
  return gradient
}

function drawImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  fit: string,
  { left, top, width, height }: DOMRect,
) {
  const { naturalWidth, naturalHeight } = image
  let drawWidth = width
  let drawHeight = height
  if (fit === 'cover' || fit === 'contain') {
    const scale = Math[fit === 'cover' ? 'max' : 'min'](
      width / naturalWidth,
      height / naturalHeight,
    )
    drawWidth = naturalWidth * scale
    drawHeight = naturalHeight * scale
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, width, height)
  ctx.clip()
  ctx.drawImage(
    image,
    left + (width - drawWidth) / 2,
    top + (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  )
  ctx.restore()
}

/** A cross-origin image would taint the canvas and make it unreadable. */
function isReadable(image: HTMLImageElement) {
  return (
    image.complete &&
    image.naturalWidth > 0 &&
    (/^(?:data|blob):/.test(image.currentSrc) ||
      new URL(image.currentSrc, location.href).origin === location.origin)
  )
}

function toLinear(channel: number) {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** The page's own background, which covers the viewport beyond `<body>`. */
function getCanvasColor() {
  const root = getComputedStyle(document.documentElement).backgroundColor
  return root === TRANSPARENT
    ? getComputedStyle(document.body).backgroundColor
    : root
}

/**
 * Average relative luminance (0 to 1) of what is painted behind `element`, or
 * `null` when it can't be read.
 *
 * Everything under the element's centre is repainted, back to front, onto a
 * tiny canvas: background colors, gradients and same-origin `<img>` pixels,
 * with opacity. Not seen: `background-image: url()`, video, pseudo-elements,
 * and anything with `pointer-events: none` (hit testing skips it).
 */
export function getBackdropLuminance(element: Element): number | null {
  const ctx = getContext()
  const box = element.getBoundingClientRect()
  if (!ctx || !box.width || !box.height) return null

  const stack = document.elementsFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  )
  const index = stack.indexOf(element)
  if (index === -1) return null

  const layers: { opacity: number; paint: () => void }[] = []
  const canvasColor = getCanvasColor()
  let key = `${box.left},${box.top},${canvasColor}`

  for (const node of stack.slice(index + 1).reverse()) {
    const style = getComputedStyle(node)
    const { backgroundColor, objectFit } = style
    const backgroundImage =
      style.backgroundSize === 'auto' ? style.backgroundImage : 'none'
    const image =
      node instanceof HTMLImageElement && isReadable(node) ? node : null
    const hasGradient = backgroundImage.includes('gradient')
    if (backgroundColor === TRANSPARENT && !hasGradient && !image) continue

    const opacity = getOpacity(node)
    if (opacity === 0) continue

    const rect = node.getBoundingClientRect()
    key += `|${backgroundColor}${backgroundImage}${image?.currentSrc}${opacity},${rect.left},${rect.top},${rect.width},${rect.height}`

    layers.push({
      opacity,
      paint: () => {
        const fill = (paint: string | CanvasGradient) => {
          ctx.fillStyle = paint
          ctx.fillRect(rect.left, rect.top, rect.width, rect.height)
        }
        fill(backgroundColor)
        if (hasGradient) {
          for (const layer of backgroundImage.split(GRADIENT_LAYER).reverse()) {
            if (layer.includes('gradient')) {
              fill(createGradient(ctx, layer, rect))
            }
          }
        }
        if (image) drawImage(ctx, image, objectFit, rect)
      },
    })
  }

  if (key === lastKey) return lastLuminance

  const scaleX = SAMPLE_WIDTH / box.width
  const scaleY = SAMPLE_HEIGHT / box.height
  ctx.setTransform(scaleX, 0, 0, scaleY, -box.left * scaleX, -box.top * scaleY)
  ctx.globalAlpha = 1
  for (const color of ['#fff', canvasColor]) {
    ctx.fillStyle = color
    ctx.fillRect(box.left, box.top, box.width, box.height)
  }
  for (const { opacity, paint } of layers) {
    ctx.globalAlpha = opacity
    paint()
  }

  const { data } = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT)
  let total = 0
  for (let i = 0; i < data.length; i += 4) {
    total +=
      0.2126 * toLinear(data[i] as number) +
      0.7152 * toLinear(data[i + 1] as number) +
      0.0722 * toLinear(data[i + 2] as number)
  }

  lastKey = key
  lastLuminance = total / (SAMPLE_WIDTH * SAMPLE_HEIGHT)
  return lastLuminance
}
