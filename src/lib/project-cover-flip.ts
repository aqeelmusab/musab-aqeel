/**
 * Remembers where a project's cover sat on screen just before a route change,
 * so the cover on the next route can morph out of that exact spot.
 *
 * Pure bookkeeping, with no animation code: `useProjectCoverFlip` plays it.
 */

export interface CoverRect {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

export interface ProjectCoverSnapshot {
  readonly slug: string
  readonly sourceEl: HTMLElement
  /** Viewport coordinates. */
  readonly rect: CoverRect
  readonly borderRadius: string
}

interface StoredSnapshot extends ProjectCoverSnapshot {
  readonly expiresAt: number
  /** Set by the first read. */
  readonly firstRead?: {
    readonly reader: HTMLElement | undefined
    readonly graceEndsAt: number
  }
}

/** A route that takes longer than this to arrive gets no morph. */
const SNAPSHOT_TTL_MS = 4000
/**
 * How long a snapshot stays readable to everyone after its first read, so a
 * discarded mount doesn't use it up for the one that replaces it.
 */
const CONSUME_GRACE_MS = 50

const covers = new Map<string, Set<HTMLElement>>()
const snapshots = new Map<string, StoredSnapshot>()
let stopTracking: (() => void) | null = null

function visibleArea({ top, left, width, height }: CoverRect): number {
  const visibleWidth =
    Math.min(left + width, window.innerWidth) - Math.max(left, 0)
  const visibleHeight =
    Math.min(top + height, window.innerHeight) - Math.max(top, 0)

  return Math.max(0, visibleWidth) * Math.max(0, visibleHeight)
}

export function isInViewport(rect: CoverRect): boolean {
  return visibleArea(rect) > 0
}

function measure(el: HTMLElement): CoverRect {
  const { top, left, width, height } = el.getBoundingClientRect()
  return { top, left, width, height }
}

/** Tracks a mounted cover. Returns its unregister function. */
export function registerProjectCover(
  slug: string,
  el: HTMLElement,
): () => void {
  const registered = covers.get(slug) ?? new Set<HTMLElement>()
  registered.add(el)
  covers.set(slug, registered)

  return () => {
    registered.delete(el)
    if (registered.size === 0 && covers.get(slug) === registered) {
      covers.delete(slug)
    }
  }
}

function clearSnapshots() {
  snapshots.clear()
  stopTracking?.()
  stopTracking = null
}

/**
 * The old route stays on screen, and scrollable, until the next one's payload
 * arrives. Follow the covers until then so the morph starts where they are now
 * rather than where they were at click time.
 */
function trackUntilUnmount() {
  const update = () => {
    let isAnyConnected = false

    for (const [slug, snapshot] of snapshots) {
      if (!snapshot.sourceEl.isConnected) continue
      isAnyConnected = true
      snapshots.set(slug, { ...snapshot, rect: measure(snapshot.sourceEl) })
    }

    if (!isAnyConnected) {
      stopTracking?.()
      stopTracking = null
    }
  }

  const expiryTimer = setTimeout(clearSnapshots, SNAPSHOT_TTL_MS)
  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', update, { passive: true })

  stopTracking = () => {
    clearTimeout(expiryTimer)
    window.removeEventListener('scroll', update)
    window.removeEventListener('resize', update)
  }
}

/**
 * Snapshots mounted covers. Call right before navigating, while they are still
 * in the DOM. Pass a slug to limit it to the one being opened.
 */
export function captureProjectCovers(onlySlug?: string): void {
  clearSnapshots()

  const expiresAt = performance.now() + SNAPSHOT_TTL_MS

  for (const [slug, elements] of covers) {
    if (onlySlug !== undefined && slug !== onlySlug) continue

    let best: { el: HTMLElement; rect: CoverRect; area: number } | null = null

    for (const el of elements) {
      const rect = measure(el)
      if (rect.width === 0 || rect.height === 0) continue

      const area = visibleArea(rect)
      if (!best || area > best.area) best = { el, rect, area }
    }

    if (best) {
      snapshots.set(slug, {
        slug,
        sourceEl: best.el,
        rect: best.rect,
        borderRadius: getComputedStyle(best.el).borderRadius,
        expiresAt,
      })
    }
  }

  if (snapshots.size > 0) trackUntilUnmount()
}

/**
 * Reads the snapshot for `slug`, or null if there is none, it expired, or the
 * cover had been scrolled out of view.
 *
 * Reading is not destructive: StrictMode mounts twice in dev and both mounts
 * must see the same thing. The second one waits for a paint, which can outlast
 * the grace window, but it reuses the element. So pass that as `reader`, and it
 * may read again for as long as the snapshot lives.
 */
export function consumeProjectCoverSnapshot(
  slug: string,
  reader?: HTMLElement,
): ProjectCoverSnapshot | null {
  const snapshot = snapshots.get(slug)
  if (!snapshot) return null

  const now = performance.now()
  if (now >= snapshot.expiresAt) {
    snapshots.delete(slug)
    return null
  }

  if (!isInViewport(snapshot.rect)) return null

  const { firstRead } = snapshot
  if (!firstRead) {
    snapshots.set(slug, {
      ...snapshot,
      firstRead: { reader, graceEndsAt: now + CONSUME_GRACE_MS },
    })
    return snapshot
  }

  const isSameReader = reader !== undefined && reader === firstRead.reader
  return isSameReader || now < firstRead.graceEndsAt ? snapshot : null
}

/**
 * Captures on browser Back/Forward, where there is no click to hook into.
 *
 * Must be installed before Next's own `popstate` listener, which swaps the DOM
 * synchronously: `window` listeners fire in registration order, whatever their
 * phase. An effect in a child of the root layout is early enough, as Next
 * registers its listener from an effect further up the tree.
 */
export function watchHistoryTraversal(): () => void {
  const capture = () => captureProjectCovers()
  window.addEventListener('popstate', capture, { capture: true })

  return () => {
    window.removeEventListener('popstate', capture, { capture: true })
  }
}
