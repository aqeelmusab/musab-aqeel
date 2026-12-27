import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  captureProjectCovers,
  consumeProjectCoverSnapshot,
  registerProjectCover,
  watchHistoryTraversal,
} from '@/lib/project-cover-flip'

class FakeCover {
  isConnected = true
  rect: { top: number; left: number; width: number; height: number }

  constructor(top: number, left = 100, width = 400, height = 250) {
    this.rect = { top, left, width, height }
  }

  getBoundingClientRect() {
    return this.rect
  }
}

describe('project cover snapshots', () => {
  let viewport: EventTarget
  let unregister: (() => void)[]

  function register(slug: string, cover: FakeCover) {
    const el = cover as unknown as HTMLElement
    const stop = registerProjectCover(slug, el)
    unregister.push(stop)
    return el
  }

  beforeEach(() => {
    vi.useFakeTimers()
    viewport = Object.assign(new EventTarget(), {
      innerWidth: 1280,
      innerHeight: 800,
    })
    vi.stubGlobal('window', viewport)
    vi.stubGlobal('getComputedStyle', () => ({ borderRadius: '2px' }))
    unregister = []
  })

  afterEach(() => {
    for (const stop of unregister) stop()
    // With nothing registered, this drops whatever the test left behind.
    captureProjectCovers()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('captures only the requested slug', () => {
    const source = register('a', new FakeCover(100))
    register('b', new FakeCover(400))

    captureProjectCovers('a')

    expect(consumeProjectCoverSnapshot('a')).toMatchObject({
      sourceEl: source,
      rect: { top: 100, left: 100, width: 400, height: 250 },
      borderRadius: '2px',
    })
    expect(consumeProjectCoverSnapshot('b')).toBeNull()
  })

  it('replaces the previous capture instead of adding to it', () => {
    register('a', new FakeCover(100))
    register('b', new FakeCover(400))

    captureProjectCovers('a')
    captureProjectCovers('b')

    expect(consumeProjectCoverSnapshot('a')).toBeNull()
    expect(consumeProjectCoverSnapshot('b')).not.toBeNull()
  })

  it('picks the most visible cover when a slug is on the page twice', () => {
    register('a', new FakeCover(700))
    const visible = register('a', new FakeCover(200))
    register('a', new FakeCover(-200))

    captureProjectCovers('a')

    expect(consumeProjectCoverSnapshot('a')?.sourceEl).toBe(visible)
  })

  it.each([
    ['above', new FakeCover(-300)],
    ['below', new FakeCover(900)],
    ['beside', new FakeCover(100, 1300)],
  ])('rejects a cover scrolled off screen (%s)', (_where, cover) => {
    register('a', cover)
    captureProjectCovers('a')

    expect(consumeProjectCoverSnapshot('a')).toBeNull()
  })

  it('stays readable for a short grace window after the first read', () => {
    register('a', new FakeCover(100))
    captureProjectCovers('a')

    const first = consumeProjectCoverSnapshot('a')
    vi.advanceTimersByTime(49)
    expect(consumeProjectCoverSnapshot('a')?.rect).toEqual(first?.rect)

    vi.advanceTimersByTime(1)
    expect(consumeProjectCoverSnapshot('a')).toBeNull()
  })

  it('lets the same element re-read after a slow StrictMode remount', () => {
    register('a', new FakeCover(100))
    captureProjectCovers('a')

    const reader = new FakeCover(0) as unknown as HTMLElement
    const other = new FakeCover(0) as unknown as HTMLElement
    const first = consumeProjectCoverSnapshot('a', reader)
    vi.advanceTimersByTime(300)

    expect(consumeProjectCoverSnapshot('a', reader)?.rect).toEqual(first?.rect)
    expect(consumeProjectCoverSnapshot('a', other)).toBeNull()
  })

  it('expires 4s after capture', () => {
    register('a', new FakeCover(100))

    captureProjectCovers('a')
    vi.advanceTimersByTime(3999)
    expect(consumeProjectCoverSnapshot('a')).not.toBeNull()

    captureProjectCovers('a')
    vi.advanceTimersByTime(4000)
    expect(consumeProjectCoverSnapshot('a')).toBeNull()
  })

  it('follows the cover while the old route is still scrollable', () => {
    const cover = new FakeCover(300)
    register('a', cover)
    captureProjectCovers('a')

    cover.rect = { ...cover.rect, top: 120 }
    viewport.dispatchEvent(new Event('scroll'))

    // Once unmounted it measures as zero, which must not be recorded.
    cover.isConnected = false
    cover.rect = { top: 0, left: 0, width: 0, height: 0 }
    viewport.dispatchEvent(new Event('scroll'))

    expect(consumeProjectCoverSnapshot('a')?.rect.top).toBe(120)
  })

  it('captures every cover on Back/Forward until stopped', () => {
    register('a', new FakeCover(100))
    register('b', new FakeCover(400))
    const stop = watchHistoryTraversal()

    viewport.dispatchEvent(new Event('popstate'))
    expect(consumeProjectCoverSnapshot('a')).not.toBeNull()
    expect(consumeProjectCoverSnapshot('b')).not.toBeNull()

    stop()
    vi.advanceTimersByTime(5000)
    viewport.dispatchEvent(new Event('popstate'))
    expect(consumeProjectCoverSnapshot('a')).toBeNull()
  })
})
