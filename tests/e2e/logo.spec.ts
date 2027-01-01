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

/**
 * The pieces must be seen running out one by one, first stroke first, through
 * the far side of their windows, before the build starts over.
 */
function expectVisibleRunOut(frames: LogoFrame[]) {
  const away = frames.map((frame) =>
    frame.offsets.map(([x, y]) => Math.hypot(x, y) >= 5),
  )
  const counts = away.map((pieces) => pieces.filter((isAway) => !isAway).length)
  const allGone = counts.indexOf(0)
  expect(allGone).toBeGreaterThan(-1)
  const leaving = away.slice(0, allGone)
  const leavingCounts = counts.slice(0, allGone)
  expect(new Set(leavingCounts).size).toBeGreaterThanOrEqual(5)
  expect(leavingCounts).toEqual([...leavingCounts].sort((a, b) => b - a))
  // Only ever the first few strokes are gone, so the M leaves before the A.
  for (const pieces of leaving) {
    expect(pieces).toEqual([...pieces].sort((a, b) => Number(b) - Number(a)))
  }

  // Empty means every piece as far from home as it ever gets: its full travel.
  const travel = frames[0]?.offsets.map((_, i) =>
    Math.max(
      ...frames.map(({ offsets }) => Math.hypot(...(offsets[i] ?? [0, 0]))),
    ),
  )
  const isEmpty = ({ offsets }: LogoFrame) =>
    offsets.every(([x, y], i) => Math.hypot(x, y) > (travel?.[i] ?? 0) - 1)
  const empty = frames.filter(isEmpty)
  // One empty frame is too brief to see, so it has to stay empty for a few.
  expect(empty.length).toBeGreaterThan(2)
  // Each piece leaves on the opposite side to the one it comes back in from.
  const out = frames[allGone]?.offsets ?? []
  for (const [i, [x, y]] of (empty[0]?.offsets ?? []).entries()) {
    const [outX, outY] = out[i] ?? [0, 0]
    expect(x * outX + y * outY).toBeLessThan(0)
  }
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
  expectVisibleRunOut(seen)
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
    expectVisibleRunOut(frames)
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
