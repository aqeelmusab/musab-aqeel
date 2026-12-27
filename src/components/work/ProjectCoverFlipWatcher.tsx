'use client'

import { useEffect } from 'react'

import { watchHistoryTraversal } from '@/lib/project-cover-flip'

/**
 * Lets project covers morph on browser Back/Forward. Lives in the root layout
 * so its listener is in place before the router's (see
 * `watchHistoryTraversal`).
 */
export default function ProjectCoverFlipWatcher() {
  useEffect(() => watchHistoryTraversal(), [])

  return null
}
