import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { gotoAndWaitForIntro } from './helpers/app'
import {
  type ConsoleErrorCollector,
  collectConsoleErrors,
} from './helpers/console'

/**
 * Animation behavior with motion enabled (the rest of the suite runs with
 * reduced motion). Assertions target end states and the shape of what happens
 * in between, never exact timings, so a slow machine doesn't fail them.
 */
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

let consoleErrors: ConsoleErrorCollector

test.beforeEach(({ page }) => {
  consoleErrors = collectConsoleErrors(page)
})

test.afterEach(() => {
  consoleErrors.assertClean()
})

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface CoverFrame {
  /** False while the cover being left is still on the page. */
  arrived: boolean
  cover: Box
  slot: Box
  transform: string
}

declare global {
  interface Window {
    __coverFrames: CoverFrame[]
    __clipRadii: number[]
  }
}

const SLUG = 'meridian-platform'
const COVER = `[data-flip-id="project-image-${SLUG}"]`

test.describe('intro and hero', () => {
  test('counts in, then fades the hero up once the intro lifts', async ({
    page,
  }) => {
    await page.goto('/')

    const fades = page.locator('[data-hero-fade]')
    await expect(fades).toHaveCount(4)
    for (const fade of await fades.all()) {
      await expect(fade).toHaveCSS('opacity', '0')
    }

    const digits = page.locator('.intro [data-counter-char]')
    for (const digit of await digits.all()) {
      await expect(digit).toHaveCSS(
        'transform',
        /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
      )
    }

    await expect(page.locator('.intro')).toBeHidden({ timeout: 15_000 })
    for (const fade of await fades.all()) {
      await expect(fade).toHaveCSS('opacity', '1')
      await expect(fade).toHaveCSS('transform', 'none')
    }
  })
})

test.describe('custom cursor', () => {
  const centerOf = (page: Page, selector: string) =>
    page.locator(selector).evaluate((el) => {
      const { left, top, width, height } = el.getBoundingClientRect()
      return {
        x: Math.round(left + width / 2),
        y: Math.round(top + height / 2),
      }
    })

  test('follows the pointer, grows over projects and ripples on press', async ({
    page,
  }) => {
    await gotoAndWaitForIntro(page, '/work')
    const dot = page.locator('[data-cursor-dot]')
    const ring = page.locator('[data-cursor-ring]')

    await page.mouse.move(700, 200)
    await expect(dot).toHaveCSS('opacity', '1')
    await expect(ring).toHaveCSS('width', '30px')

    // The dot is on the tighter spring, so the ring trails it.
    await page.evaluate(() => {
      const xOf = (selector: string) =>
        new DOMMatrix(
          getComputedStyle(document.querySelector(selector) as Element)
            .transform,
        ).e
      const frames: { dot: number; ring: number }[] = []
      Object.assign(window, { __cursorFrames: frames })
      const sample = () => {
        frames.push({
          dot: xOf('[data-cursor-dot]'),
          ring: xOf('[data-cursor-ring]'),
        })
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.mouse.move(300, 250)
    await expect
      .poll(() => centerOf(page, '[data-cursor-dot]'))
      .toEqual({ x: 300, y: 250 })
    await expect
      .poll(() => centerOf(page, '[data-cursor-ring]'))
      .toEqual({ x: 300, y: 250 })
    const midFlight = await page.evaluate(() =>
      (
        window as unknown as { __cursorFrames: { dot: number; ring: number }[] }
      ).__cursorFrames.filter(({ dot }) => dot < 690 && dot > 310),
    )
    expect(midFlight.length).toBeGreaterThan(0)
    for (const frame of midFlight) {
      expect(frame.ring).toBeGreaterThan(frame.dot)
    }

    await page.locator(COVER).hover()
    const label = ring.getByText('View')
    await expect(ring).toHaveCSS('width', '64px')
    await expect(label).toHaveCSS('opacity', '1')
    await expect(label).toHaveCSS('filter', 'blur(0px)')

    await page.mouse.move(700, 200)
    await expect(label).toHaveCount(0)
    await expect(ring).toHaveCSS('width', '30px')

    const cursorLayers = page.locator('div.z-10000')
    await expect(cursorLayers).toHaveCount(2)
    await page.mouse.down()
    await expect(cursorLayers).toHaveCount(3)
    await page.mouse.up()
    await expect(cursorLayers).toHaveCount(2)
    await expect
      .poll(() => centerOf(page, '[data-cursor-dot]'))
      .toEqual({ x: 700, y: 200 })
  })
})

test.describe('mobile menu', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  const menuOf = (page: Page) =>
    page.getByRole('dialog', { name: 'Navigation menu' })

  const clipRadiusOf = (page: Page) =>
    menuOf(page).evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).clipPath.replace('circle(', '')),
    )

  async function expectFullyOpen(page: Page) {
    const menu = menuOf(page)
    await expect.poll(() => clipRadiusOf(page)).toBe(160)
    for (const link of await menu.locator('[data-menu-link]').all()) {
      await expect(link).toHaveCSS(
        'transform',
        /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
      )
    }
    await expect(menu.getByRole('link', { name: 'Get in touch' })).toBeVisible()
  }

  test('opens, and unmounts once its exit has played', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    const toggle = page.locator('header button[aria-expanded]')

    await toggle.click()
    await expectFullyOpen(page)

    await toggle.click()
    await expect(menuOf(page)).toBeAttached()
    await expect(menuOf(page)).toHaveCount(0)
  })

  test('reverses from wherever it is when interrupted', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    const toggle = page.locator('header button[aria-expanded]')

    // Toggle from inside the page, at set radii, so that the interruptions
    // land mid-flight no matter how slow the round trips are.
    await toggle.evaluate((button: HTMLButtonElement) => {
      window.__clipRadii = []
      const interruptions = [
        (radius: number) => radius > 60,
        (radius: number) => radius < 50,
      ]

      const sample = () => {
        const menu = document.querySelector('[role="dialog"]')
        if (menu) {
          const radius = Number.parseFloat(
            getComputedStyle(menu).clipPath.replace('circle(', ''),
          )
          window.__clipRadii.push(radius)
          if (interruptions[0]?.(radius)) {
            interruptions.shift()
            button.click()
          }
        }
        requestAnimationFrame(sample)
      }

      button.click()
      requestAnimationFrame(sample)
    })

    await expectFullyOpen(page)

    const radii = await page.evaluate(() => window.__clipRadii)
    expect(radii.every(Number.isFinite)).toBe(true)

    // Up, back down, up again: two turning points and no jumps to an end.
    const peak = radii.findIndex((r, i) => i > 0 && r > (radii[i + 1] ?? r))
    const trough = radii.findIndex(
      (r, i) => i > peak && r < (radii[i + 1] ?? r),
    )
    expect(radii[peak]).toBeGreaterThan(60)
    expect(radii[peak]).toBeLessThan(160)
    expect(radii[trough]).toBeLessThan(50)
    expect(radii[trough]).toBeGreaterThan(0)
    expect(radii.at(-1)).toBe(160)
  })
})

test.describe('project cover morph', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  /** Navigates while recording the shared cover on every rendered frame. */
  async function recordMorph(
    page: Page,
    path: string,
    navigate: () => Promise<unknown>,
  ) {
    await page.evaluate((selector) => {
      const frames: CoverFrame[] = []
      window.__coverFrames = frames
      const toBox = ({ x, y, width, height }: DOMRect): Box => ({
        x,
        y,
        width,
        height,
      })

      const source = document.querySelector(`main ${selector}`)

      const sample = () => {
        if (window.__coverFrames !== frames) return
        const cover = document.querySelector(`main ${selector}`)
        if (cover?.parentElement) {
          frames.push({
            arrived: cover !== source,
            cover: toBox(cover.getBoundingClientRect()),
            slot: toBox(cover.parentElement.getBoundingClientRect()),
            transform: getComputedStyle(cover).transform,
          })
        }
        requestAnimationFrame(sample)
      }
      sample()
    }, COVER)

    await navigate()
    await expect(page).toHaveURL(path)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const last = window.__coverFrames.at(-1)
          return (
            last?.arrived &&
            JSON.stringify(last.cover) === JSON.stringify(last.slot)
          )
        }),
      )
      .toBe(true)

    return page.evaluate(() => window.__coverFrames)
  }

  function expectMorph(frames: CoverFrame[]) {
    const source = frames.findLast((frame) => !frame.arrived)
    const arrived = frames.filter((frame) => frame.arrived)
    const first = arrived[0]
    const last = arrived.at(-1)
    if (!source || !first || !last) throw new Error('No cover was recorded')

    const from = source.cover.width
    const to = last.slot.width
    expect(Math.abs(to - from)).toBeGreaterThan(100)

    // Starts by the source box and passes through sizes in between.
    expect(Math.abs(first.cover.width - from)).toBeLessThan(
      Math.abs(first.cover.width - to),
    )
    const between = arrived.filter(
      ({ cover }) =>
        cover.width > Math.min(from, to) + 1 &&
        cover.width < Math.max(from, to) - 1,
    )
    expect(between.length).toBeGreaterThan(2)

    // Resized for real, never scaled, and without moving the page around it.
    for (const { slot, cover, transform } of between) {
      expect(slot.width).toBeCloseTo(to, 0)
      expect(slot.height).toBeCloseTo(last.slot.height, 0)
      if (transform !== 'none')
        expect(transform).toMatch(/^matrix\(1, 0, 0, 1,/)
      expect(cover.width / cover.height).toBeGreaterThan(1.59)
      expect(cover.width / cover.height).toBeLessThan(2.01)
    }
  }

  async function expectNoLeftovers(page: Page) {
    await expect(page.locator('body > [data-flip-id]')).toHaveCount(0)
    await expect(page.locator(COVER)).toHaveAttribute(
      'style',
      /^background-color: ?var\(--color-surface\);?$/,
    )
  }

  test('plays on card click and on browser Back and Forward', async ({
    page,
  }) => {
    await gotoAndWaitForIntro(page, '/work')
    await expect(page.locator(COVER)).toBeInViewport()

    const opened = await recordMorph(page, `/work/${SLUG}`, () =>
      page.locator(COVER).click(),
    )
    expectMorph(opened)
    await expectNoLeftovers(page)
    for (const fade of await page.locator('[data-case-fade]').all()) {
      await expect(fade).toHaveCSS('opacity', '1')
    }

    const back = await recordMorph(page, '/work', () => page.goBack())
    expectMorph(back)
    await expectNoLeftovers(page)

    const forward = await recordMorph(page, `/work/${SLUG}`, () =>
      page.goForward(),
    )
    expectMorph(forward)
    await expectNoLeftovers(page)
  })

  test('plays on the Back button', async ({ page, baseURL }) => {
    // The button only goes back through history for same-origin visitors.
    await page.goto(`/work/${SLUG}`, { referer: `${baseURL}/work` })
    await expect(page.locator('.intro')).toBeHidden({ timeout: 15_000 })
    await page.evaluate(() => {
      const { next } = window as unknown as {
        next: { router: { push: (href: string) => void } }
      }
      next.router.push('/work')
    })
    await expect(page).toHaveURL('/work')
    await expect(page.locator(COVER)).toBeInViewport()

    const frames = await recordMorph(page, `/work/${SLUG}`, () =>
      page.getByRole('button', { name: '← Back' }).click(),
    )
    expectMorph(frames)
    await expectNoLeftovers(page)
  })
})
