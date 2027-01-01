import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { gotoAndWaitForIntro } from './helpers/app'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

interface LogoFrame {
  introGone: boolean
  /** Something is painted: the mark is shown and a piece is in its window. */
  visible: boolean
  finished: boolean
  /** How far each of the seven pieces is from home, in the mark's units. */
  offsets: [x: number, y: number][]
  path: string
}

declare global {
  interface Window {
    __logoFrames: LogoFrame[]
  }
}

const LOGO = 'header a[aria-label="Musab Aqeel - Home"]'
const WHITE = /^oklab\((1|0\.9999\d*) /
const BLACK = /^oklab\(0 /

/** Records the logo on every frame, from before the page's own scripts run. */
async function recordLogo(page: Page) {
  await page.addInitScript(() => {
    window.__logoFrames = []
    const sample = () => {
      const intro = document.querySelector('.intro')
      const mark = document.querySelector('[data-logo-mark]')
      const solid = document.querySelector('[data-logo-solid]')
      const pieces = document.querySelector<SVGGElement>('[data-logo-pieces]')
      const home = pieces?.getCTM()?.inverse()
      if (intro && mark && solid && pieces && home) {
        const offsets = [...pieces.querySelectorAll<SVGUseElement>('use')].map(
          (piece): [number, number] => {
            const ctm = piece.getCTM()
            if (!ctm) return [0, 0]
            const { e, f } = home.multiply(ctm)
            return [e, f]
          },
        )
        window.__logoFrames.push({
          introGone: getComputedStyle(intro).visibility === 'hidden',
          visible: getComputedStyle(mark).visibility === 'visible',
          finished: getComputedStyle(solid).opacity === '1',
          offsets,
          path: location.pathname,
        })
      }
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
}

const takeFrames = (page: Page) =>
  page.evaluate(() => window.__logoFrames.splice(0))

async function waitUntilFinished(page: Page) {
  await expect(page.locator('[data-logo-solid]')).toHaveCSS('opacity', '1')
  // Let the recorder see the final frame too.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => setTimeout(done))),
  )
}

function expectSequentialPass(progress: number[][]) {
  const counts = progress.map((strokes) => {
    const current = strokes.findLastIndex((value) => value > 0.01)
    // No stroke can start until all preceding strokes have finished.
    for (let i = 0; i < current; i++) {
      expect(strokes[i]).toBeCloseTo(1)
    }
    return current + 1
  })
  expect(new Set(counts).size).toBeGreaterThanOrEqual(5)
  expect(counts).toEqual([...counts].sort((a, b) => a - b))
  expect(counts.at(-1)).toBe(7)
}

function expectSymmetricReplay(frames: LogoFrame[]) {
  // The M's first stroke exits upward and resets below its window to redraw.
  const reset = frames.findIndex(({ offsets }) => (offsets[0]?.[1] ?? 0) > 364)
  expect(reset).toBeGreaterThan(0)
  // Repeated hovers can start another replay after the first one finishes.
  const end = frames.findIndex((frame, i) => i > reset && frame.finished)
  expect(end).toBeGreaterThan(reset)
  const entry = frames[reset]?.offsets ?? []
  // Project onto each stroke's travel: 0 to 1 on exit, -1 to 0 on entry.
  const travel = frames.slice(0, end + 1).map(({ offsets }) =>
    entry.map(([dx, dy], i) => {
      const [x, y] = offsets[i] ?? [0, 0]
      return -(x * dx + y * dy) / (dx * dx + dy * dy)
    }),
  )
  expectSequentialPass(travel.slice(0, reset))
  const redraw = travel.slice(reset).map((row) => row.map((value) => 1 + value))
  expectSequentialPass(redraw)
  const empty = redraw.filter((row) => row.every((value) => value < 0.01))
  expect(empty.length).toBeGreaterThan(2)
}

test('stays hidden until the intro has left, then builds', async ({ page }) => {
  await recordLogo(page)
  await gotoAndWaitForIntro(page, '/')
  await waitUntilFinished(page)

  const frames = await takeFrames(page)
  const during = frames.filter((frame) => !frame.introGone)
  expect(during.length).toBeGreaterThan(0)
  expect(during.some((frame) => frame.visible)).toBe(false)

  const shown = frames.filter((frame) => frame.visible)
  expect(shown[0]?.finished).toBe(false)
  expect(shown.at(-1)?.finished).toBe(true)
})

test('replays on hover and ignores retriggers mid-run', async ({ page }) => {
  await recordLogo(page)
  await gotoAndWaitForIntro(page, '/work')
  await waitUntilFinished(page)
  await takeFrames(page)

  // Restarting on every entry would keep it from ever finishing.
  const { x, y } = await page.locator(LOGO).evaluate((el) => {
    const box = el.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  const seen: LogoFrame[] = []
  await expect(async () => {
    await page.mouse.move(x, y)
    await page.mouse.move(600, 500)
    seen.push(...(await takeFrames(page)))
    const finished = seen.map((frame) => frame.finished)
    expect(finished).toContain(false)
    expect(finished.lastIndexOf(true)).toBeGreaterThan(finished.indexOf(false))
  }).toPass({ intervals: [100], timeout: 10_000 })
  expectSymmetricReplay(seen)
})

test.describe('on touch', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })

  test('replays on tap, through the navigation it triggers', async ({
    page,
  }) => {
    await recordLogo(page)
    await gotoAndWaitForIntro(page, '/work')
    await waitUntilFinished(page)
    await takeFrames(page)

    await page.locator(LOGO).tap()
    await expect(page).toHaveURL('/')
    await waitUntilFinished(page)

    const frames = await takeFrames(page)
    expectSymmetricReplay(frames)
    const arrived = frames.filter(({ path }) => path === '/')
    expect(arrived.filter((frame) => !frame.finished).length).toBeGreaterThan(5)
    expect(arrived.at(-1)?.finished).toBe(true)
  })
})

test.describe('color', () => {
  test('follows a theme change and back', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    const mark = page.locator(`${LOGO} svg`)
    await expect(mark).toHaveCSS('color', WHITE)

    for (const [background, color] of [
      ['white', BLACK],
      ['black', WHITE],
    ] as const) {
      await page.evaluate((value) => {
        document.documentElement.style.setProperty('--color-bg', value)
      }, background)
      await expect(mark).toHaveCSS('color', color)
    }
  })

  test('follows a light section scrolling under the clear header', async ({
    page,
  }) => {
    await gotoAndWaitForIntro(page, '/')
    const mark = page.locator(`${LOGO} svg`)
    await page.locator('main').evaluate((main) => {
      const section = document.createElement('section')
      section.style.cssText =
        'margin-top:60px;height:300px;background:linear-gradient(#fff,#eee)'
      main.prepend(section)
    })
    await expect(mark).toHaveCSS('color', WHITE)

    await page.evaluate(() => window.scrollTo(0, 50))
    await expect(mark).toHaveCSS('color', BLACK)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(mark).toHaveCSS('color', WHITE)
  })

  test('reads the pixels of a cover image', async ({ page }) => {
    await page.route('**/_next/image?**', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800"><rect width="1600" height="800" fill="#fff"/></svg>',
      }),
    )
    await gotoAndWaitForIntro(page, '/work/aura-commerce')
    await expect(page.locator(`${LOGO} svg`)).toHaveCSS('color', BLACK)
  })
})

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('mirrors the hamburger inset and grows with desktop navigation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await gotoAndWaitForIntro(page, '/')
    const inset = await page
      .getByRole('button', { name: 'Open menu' })
      .evaluate((el) => window.innerWidth - el.getBoundingClientRect().right)
    const mark = page.locator('[data-logo-solid]')
    expect(await mark.boundingBox()).toMatchObject({
      x: inset,
      width: 36,
      height: 16,
    })

    await page.setViewportSize({ width: 1024, height: 844 })
    const left = await page
      .locator(LOGO)
      .evaluate((el) => el.getBoundingClientRect().left)
    expect(await mark.boundingBox()).toMatchObject({
      x: left,
      width: 40,
      height: 18,
    })
  })

  test('is finished from the start and never moves', async ({ page }) => {
    await recordLogo(page)
    await gotoAndWaitForIntro(page, '/')
    await page.locator(LOGO).hover()
    await page.waitForTimeout(300)

    const shown = (await takeFrames(page)).filter((frame) => frame.visible)
    expect(shown[0]?.introGone).toBe(false)
    expect(shown.every((frame) => frame.finished)).toBe(true)
  })
})
