'use client'

import Link from 'next/link'
import type { ComponentProps } from 'react'

import { captureProjectCovers } from '@/lib/project-cover-flip'

type WorkIndexLinkProps = Omit<ComponentProps<typeof Link>, 'href' | 'onClick'>

/** Link to `/work` that lets the covers on this page morph into the index. */
export default function WorkIndexLink(props: WorkIndexLinkProps) {
  return <Link {...props} href="/work" onClick={() => captureProjectCovers()} />
}
