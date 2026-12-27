'use client'

import { useGSAP } from '@gsap/react'
import { gsap } from 'gsap'
import { useRef } from 'react'
import RevealText from '@/components/ui/reveal/RevealText'
import Tag from '@/components/ui/Tag'
import ProjectCard from '@/components/work/ProjectCard'
import { ProjectCoverImage } from '@/components/work/ProjectCoverImage'
import { WorkDivider, WorkSection } from '@/components/work/WorkSection'
import { usePrefersReducedMotion } from '@/lib/hooks/usePrefersReducedMotion'
import { easeFn } from '@/lib/motion'
import { playOnNextTick } from '@/lib/play-on-next-tick'
import { getOtherProjects } from '@/lib/projects'
import type { Project } from '@/types'

gsap.registerPlugin(useGSAP)

const caseFades = {
  meta: { y: 8, duration: 0.4, delay: 0.3 },
  title: { y: 12, duration: 0.5, delay: 0.35 },
  content: { y: 20, duration: 0.6, delay: 0.45 },
} as const

type CaseFade = keyof typeof caseFades

/** Hidden state, rendered on the server so nothing flashes before mount. */
function fadeSeed(name: CaseFade) {
  return {
    opacity: 0,
    transform: `translateY(${caseFades[name].y}px)`,
  }
}

interface CaseStudyProps {
  project: Project
}

export default function CaseStudy({ project }: CaseStudyProps) {
  const articleRef = useRef<HTMLElement>(null)
  const reducedMotion = usePrefersReducedMotion()
  const otherProjects = getOtherProjects(project.slug)

  useGSAP(
    () => {
      const targets = gsap.utils.toArray<HTMLElement>('[data-case-fade]')

      // The seed hides content, so reduced motion has to reveal it explicitly.
      if (reducedMotion) {
        gsap.killTweensOf(targets)
        gsap.set(targets, { opacity: 1, clearProps: 'transform' })
        return
      }

      const fades = gsap.timeline()
      for (const target of targets) {
        const { duration, delay } =
          caseFades[target.dataset.caseFade as CaseFade]

        fades.to(
          target,
          {
            opacity: 1,
            y: 0,
            duration,
            ease: easeFn.out,
            clearProps: 'transform',
          },
          delay,
        )
      }
      return playOnNextTick(fades)
    },
    { scope: articleRef, dependencies: [reducedMotion] },
  )

  return (
    <article ref={articleRef}>
      {/* Hero image */}
      <ProjectCoverImage
        project={project}
        aspectClassName="aspect-16/8 w-full"
        imageClassName="transition-opacity duration-500"
        overlayStyle={{
          background:
            'linear-gradient(to top, var(--color-bg) 0%, transparent 50%)',
        }}
        priority
        sizes="(max-width: 768px) 100vw, 100vw"
      >
        <div className="absolute bottom-8 left-6 md:left-12 lg:left-24">
          <p
            data-case-fade="meta"
            className="mb-2 font-mono text-xs"
            style={{
              ...fadeSeed('meta'),
              color: 'var(--color-text-secondary)',
            }}
          >
            {project.type} / {project.year}
          </p>
          <h1
            data-case-fade="title"
            className="font-display text-3xl font-semibold tracking-tight md:text-5xl lg:text-6xl"
            style={fadeSeed('title')}
          >
            {project.title}
          </h1>
        </div>
      </ProjectCoverImage>

      {/* Content */}
      <div data-case-fade="content" style={fadeSeed('content')}>
        {/* Overview */}
        <WorkSection containerClassName="grid grid-cols-1 gap-12 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <p
              className="font-body text-xl leading-relaxed"
              style={{
                fontWeight: 300,
                color: 'var(--color-text-secondary)',
              }}
            >
              {project.summary}
            </p>
          </div>
          <div className="flex flex-col gap-4">
            <MetaRow label="Client" value={project.client} />
            <MetaRow label="Year" value={project.year} />
            <MetaRow label="Role" value="Full Stack Development" />
            <div>
              <span
                className="mb-2 block font-mono text-xs tracking-widest uppercase"
                style={{ color: 'var(--color-text-tertiary)' }}
              >
                Stack
              </span>
              <div className="flex flex-wrap gap-1.5">
                {project.tags.map((tag) => (
                  <Tag key={tag}>{tag}</Tag>
                ))}
              </div>
            </div>
            {project.liveUrl && (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-body mt-2 inline-flex items-center gap-1.5 text-sm"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                View live ↗
              </a>
            )}
          </div>
        </WorkSection>

        <WorkDivider />

        {/* Problem */}
        <CaseSection label="Problem" content={project.problem} />

        {/* Approach */}
        <CaseSection label="Approach" content={project.approach} />

        {/* Key Decisions */}
        <WorkSection>
          <span className="section-label mb-8 block">Key Decisions</span>
          <div className="flex flex-col gap-10">
            {project.decisions.map((d, i) => (
              <RevealText key={d.title} delay={i * 0.08}>
                <h3 className="font-display mb-3 text-xl font-medium tracking-tight md:text-2xl">
                  {d.title}
                </h3>
                <p
                  className="font-body max-w-170 text-sm leading-relaxed"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  {d.description}
                </p>
              </RevealText>
            ))}
          </div>
        </WorkSection>

        {/* Outcome */}
        <WorkSection>
          <span className="section-label mb-8 block">Outcome</span>
          {project.outcomeMetrics && (
            <RevealText>
              <div className="mb-10 flex flex-wrap items-center gap-10 md:gap-16">
                {project.outcomeMetrics.map((m) => (
                  <div key={m.label} className="flex flex-col">
                    <span className="font-mono text-4xl font-normal md:text-5xl">
                      {m.value}
                    </span>
                    <span
                      className="font-body mt-1 text-xs"
                      style={{ color: 'var(--color-text-tertiary)' }}
                    >
                      {m.label}
                    </span>
                  </div>
                ))}
              </div>
            </RevealText>
          )}
          <RevealText delay={0.1}>
            <p
              className="font-body max-w-170 text-base leading-relaxed"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {project.outcome}
            </p>
          </RevealText>
        </WorkSection>

        {/* Stack Breakdown */}
        <WorkSection>
          <span className="section-label mb-8 block">Stack Breakdown</span>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {project.stack.map((s, i) => (
              <RevealText key={s.name} delay={i * 0.06}>
                <div
                  className="rounded-xs p-5"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-border-sub)',
                  }}
                >
                  <h4 className="font-display mb-2 text-base font-medium">
                    {s.name}
                  </h4>
                  <p
                    className="font-body text-sm leading-relaxed"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {s.reason}
                  </p>
                </div>
              </RevealText>
            ))}
          </div>
        </WorkSection>

        <WorkDivider />

        {/* More Work */}
        <WorkSection>
          <span className="section-label mb-8 block">More work</span>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {otherProjects.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
        </WorkSection>
      </div>
    </article>
  )
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span
        className="mb-1 block font-mono text-xs tracking-widest uppercase"
        style={{ color: 'var(--color-text-tertiary)' }}
      >
        {label}
      </span>
      <span
        className="font-body text-sm"
        style={{ color: 'var(--color-text-secondary)' }}
      >
        {value}
      </span>
    </div>
  )
}

function CaseSection({ label, content }: { label: string; content: string }) {
  return (
    <WorkSection>
      <span className="section-label mb-8 block">{label}</span>
      <RevealText>
        <p
          className="font-body max-w-170 text-base leading-relaxed"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          {content}
        </p>
      </RevealText>
    </WorkSection>
  )
}
