import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { gotoAndWaitForIntro } from './helpers/app'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

interface LogoFrame {
  introGone: boolean
  /** Something is painted: the mark is shown and a piece is in its window. */
  visible: boolean
  finished: boolean
  /** How many of the seven pieces are in place. */
  piecesHome: number
  /** The first stroke, last to leave, is fully outside its window. */
  empty: boolean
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
      if (intro && mark && solid) {
        const offsets = [
          ...document.querySelectorAll<SVGGElement>('[data-logo-piece]'),
        ].map((piece) => {
          const matrix = piece.transform.baseVal.consolidate()?.matrix
          return matrix ? Math.hypot(matrix.e, matrix.f) : 0
        })
        window.__logoFrames.push({
          introGone: getComputedStyle(intro).visibility === 'hidden',
          visible: getComputedStyle(mark).visibility === 'visible',
          finished: getComputedStyle(solid).opacity === '1',
          piecesHome: offsets.filter((offset) => offset < 5).length,
          empty: (offsets[0] ?? 0) > 364,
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

/** The pieces must be seen leaving one by one before the build starts over. */
function expectVisibleRewind(frames: LogoFrame[]) {
  const counts = frames.map((frame) => frame.piecesHome)
  const leaving = counts.slice(0, counts.indexOf(0))
  expect(counts).toContain(0)
  expect(new Set(leaving).size).toBeGreaterThanOrEqual(5)
  expect(leaving).toEqual([...leaving].sort((a, b) => b - a))
  // One empty frame is too brief to see, so it has to stay empty for a few.
  expect(frames.filter((frame) => frame.empty).length).toBeGreaterThan(2)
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
  expectVisibleRewind(seen)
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
    expectVisibleRewind(frames)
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
      height: 18,
    })

    await page.setViewportSize({ width: 1024, height: 844 })
    const left = await page
      .locator(LOGO)
      .evaluate((el) => el.getBoundingClientRect().left)
    expect(await mark.boundingBox()).toMatchObject({
      x: left,
      width: 40,
      height: 20,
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
