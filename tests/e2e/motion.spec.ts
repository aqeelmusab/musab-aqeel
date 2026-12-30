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

test.describe('reveals', () => {
  test('drop the dust filter once finished and restore it in reverse', async ({
    page,
  }) => {
    await gotoAndWaitForIntro(page, '/')
    await page.mouse.move(5, 5)

    // The hero heading reveals on load, the section heading on scroll.
    await expect(page.locator('h1').first()).toHaveCSS('filter', 'none')

    const heading = page.locator('#about h2')
    const block = page.locator('#about [data-reveal]').first()
    for (const target of [heading, block]) {
      await expect(target).toHaveCSS('filter', /^url/)
    }

    await heading.evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 200)
    })
    for (const target of [heading, block]) {
      await expect(target).toHaveCSS('filter', 'none')
    }

    await page.evaluate(() => window.scrollTo(0, 0))
    for (const target of [heading, block]) {
      await expect(target).toHaveCSS('filter', /^url/)
    }
  })
})

test.describe('contact form replay', () => {
  test('stays visible after it resets, then follows scroll again', async ({
    page,
  }) => {
    await page.route('**/api/contact', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      }),
    )
    await gotoAndWaitForIntro(page, '/')

    await page.locator('#contact-name').fill('Playwright Smoke')
    await page.locator('#contact-email').fill('smoke@example.com')
    await page.locator('#contact-project-type').selectOption('build')
    await page.locator('#contact-budget').selectOption('15k_30k')
    await page.locator('#contact-message').fill('End-to-end test message.')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.locator('#contact form [role="status"]')).toContainText(
      'Message received.',
    )

    // Leaves the last fields inside their scroll range, where the scrubbed
    // reveal on its own would show them partly faded.
    await page.locator('#contact-message').evaluate((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY
      window.scrollTo(0, top - window.innerHeight * 0.88)
    })

    // Lowest opacity each block falls to once its replay has shown it in full.
    const lowest = await page.evaluate(async () => {
      const form = document.querySelector('#contact form')
      while (document.querySelector('#contact form') === form) {
        await new Promise(requestAnimationFrame)
      }
      const blocks = [
        ...document.querySelectorAll('#contact form [data-reveal]'),
      ]
      const lows = blocks.map(() => Number.NaN)
      const start = performance.now()
      while (performance.now() - start < 3500) {
        blocks.forEach((block, i) => {
          const opacity = Number(getComputedStyle(block).opacity)
          const low = lows[i] ?? Number.NaN
          if (!Number.isNaN(low)) lows[i] = Math.min(low, opacity)
          else if (opacity === 1) lows[i] = 1
        })
        await new Promise(requestAnimationFrame)
      }
      return lows
    })
    expect(lowest).toEqual([1, 1, 1, 1, 1])

    // Scrolling on hands the block over to the scrub, without a flicker.
    const block = page.locator('#contact form [data-reveal]').nth(3)
    const lowestInHandoff = await block.evaluate(async (el) => {
      const top = el.getBoundingClientRect().top + window.scrollY
      window.scrollTo(0, top - window.innerHeight * 0.5)
      let low = 1
      const start = performance.now()
      while (performance.now() - start < 1200) {
        await new Promise(requestAnimationFrame)
        low = Math.min(low, Number(getComputedStyle(el).opacity))
      }
      return low
    })
    expect(lowestInHandoff).toBe(1)

    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(block).toHaveCSS('opacity', '0')
  })
})

test.describe('marquee', () => {
  const rowsOf = (page: Page) => page.locator('[data-marquee-row]')

  const offsetsOf = (page: Page) =>
    rowsOf(page).evaluateAll((rows) =>
      rows.map(
        (row) =>
          new DOMMatrix(
            getComputedStyle(row.firstElementChild as Element).transform,
          ).e,
      ),
    )

  async function expectStill(page: Page) {
    const before = await offsetsOf(page)
    await page.waitForTimeout(300)
    expect(await offsetsOf(page)).toEqual(before)
  }

  const pauseButtonOf = (page: Page) =>
    page.getByRole('button', { name: 'Pause moving text' })

  async function expectMoving(page: Page) {
    const [left = 0, right = 0] = await offsetsOf(page)
    await expect.poll(async () => (await offsetsOf(page))[0]).toBeLessThan(left)
    await expect
      .poll(async () => (await offsetsOf(page))[1])
      .toBeGreaterThan(right)
  }

  async function expectStops(page: Page) {
    await expect(() => expectStill(page)).toPass({ timeout: 5_000 })
  }

  for (const width of [390, 3840]) {
    test(`fills a ${width}px screen and loops without a gap`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await gotoAndWaitForIntro(page, '/')
      await rowsOf(page).first().scrollIntoViewIfNeeded()

      await expectMoving(page)

      const rows = await rowsOf(page).evaluateAll((elements) =>
        elements.map((row) => {
          const [first, clones] = row.firstElementChild?.children ?? []
          const copies = [first, ...(clones?.children ?? [])].map((copy) =>
            (copy as Element).getBoundingClientRect(),
          )
          return {
            rowWidth: row.getBoundingClientRect().width,
            copies: copies.map(({ left, width }) => ({ left, width })),
          }
        }),
      )
      for (const { rowWidth, copies } of rows) {
        const period = copies[0]?.width ?? 0
        expect((copies.length - 1) * period).toBeGreaterThanOrEqual(rowWidth)
        copies.slice(1).forEach(({ left }, i) => {
          expect(left - (copies[i]?.left ?? 0)).toBeCloseTo(period, 0)
        })
      }

      // A filter around moving content re-renders on every frame.
      await expect(
        page.locator('[data-reveal]', { has: rowsOf(page) }),
      ).toHaveCSS('filter', 'none')
    })
  }

  test('pauses off screen and picks up again', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    await rowsOf(page).first().scrollIntoViewIfNeeded()
    const [start = 0] = await offsetsOf(page)
    await expect
      .poll(async () => (await offsetsOf(page))[0])
      .toBeLessThan(start)

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(rowsOf(page).first()).not.toBeInViewport()
    await page.waitForTimeout(300)
    await expectStill(page)

    const [paused = 0] = await offsetsOf(page)
    await rowsOf(page).first().scrollIntoViewIfNeeded()
    await expect
      .poll(async () => (await offsetsOf(page))[0])
      .toBeLessThan(paused)
  })

  test('stays still for reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await gotoAndWaitForIntro(page, '/')
    await rowsOf(page).first().scrollIntoViewIfNeeded()
    await expectStill(page)
    await expect(pauseButtonOf(page)).toHaveCount(0)
  })

  test('glides to a stop on hover and resumes on leave', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    const button = pauseButtonOf(page)
    await button.scrollIntoViewIfNeeded()
    await expectMoving(page)

    await button.evaluate((el) => {
      el.addEventListener('pointerenter', () => {
        const track = document.querySelector('[data-marquee-row] > div')
        const { e } = new DOMMatrix(
          getComputedStyle(track as Element).transform,
        )
        Object.assign(window, { __hoveredAt: e })
      })
    })
    await button.hover()
    await expectStops(page)

    // It coasted on after the pointer arrived instead of stopping dead.
    const hoveredAt = await page.evaluate(
      () => (window as unknown as { __hoveredAt: number }).__hoveredAt,
    )
    expect((await offsetsOf(page))[0]).toBeLessThan(hoveredAt - 2)

    await page.mouse.move(0, 0)
    await expectMoving(page)
    await expect(button).toHaveAttribute('aria-pressed', 'false')
  })

  test('speeds up while scrolling, then settles', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    await page.mouse.move(5, 5)
    await pauseButtonOf(page).evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 500)
    })

    /** Average px/s of the first row over `ms`, measured inside the page. */
    const speedOver = (ms: number) =>
      page.evaluate(async (duration) => {
        const track = document.querySelector('[data-marquee-row] > div')
        const x = () =>
          new DOMMatrix(getComputedStyle(track as Element).transform).e
        const from = x()
        const start = performance.now()
        await new Promise((resolve) => setTimeout(resolve, duration))
        return Math.abs(x() - from) / ((performance.now() - start) / 1000)
      }, ms)

    await page.waitForTimeout(1500)
    const cruising = await speedOver(500)

    const boosted = speedOver(500)
    await page.mouse.wheel(0, 300)
    expect(await boosted).toBeGreaterThan(cruising * 1.3)

    await expect
      .poll(() => speedOver(300), { timeout: 10_000 })
      .toBeLessThan(cruising * 1.1)
  })

  test('stays paused by a click after the pointer leaves, even on scroll', async ({
    page,
  }) => {
    await gotoAndWaitForIntro(page, '/')
    const button = pauseButtonOf(page)
    await button.evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 500)
    })
    await button.click()
    await page.mouse.move(5, 5)
    await expectStops(page)

    const before = await offsetsOf(page)
    const top = await page.evaluate(() => window.scrollY)
    await page.mouse.wheel(0, 200)
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(top + 100)
    expect(await offsetsOf(page)).toEqual(before)
  })

  test('can be paused from the keyboard', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    const button = pauseButtonOf(page)
    await button.focus()
    await expectMoving(page)

    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expectStops(page)

    await page.keyboard.press('Space')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expectMoving(page)
  })

  test('cannot be dragged or selected', async ({ page }) => {
    await gotoAndWaitForIntro(page, '/')
    const button = pauseButtonOf(page)
    await button.scrollIntoViewIfNeeded()
    await button.hover()
    await expectStops(page)
    const before = await offsetsOf(page)

    const box = await button.boundingBox()
    if (!box) throw new Error('The marquee has no box')
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + 300, y)
    await page.mouse.down()
    await page.mouse.move(box.x + 700, y, { steps: 5 })
    expect(await offsetsOf(page)).toEqual(before)
    expect(await page.evaluate(() => String(getSelection()))).toBe('')
    await page.mouse.up()
  })

  test.describe('on touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    test('pauses on tap and resumes on the next', async ({ page }) => {
      await gotoAndWaitForIntro(page, '/')
      const button = pauseButtonOf(page)
      await button.scrollIntoViewIfNeeded()
      await expectMoving(page)

      await button.tap()
      await expectStops(page)
      await button.tap()
      await expectMoving(page)
    })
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
