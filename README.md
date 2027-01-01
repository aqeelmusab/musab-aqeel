# Musab Aqeel

Personal portfolio and case-study site. Next.js 16 App Router: the home and work surfaces prerender like you'd expect on Vercel, but this is not `output: 'export'`; production is still `next start` on Node. GSAP and Lenis handle the motion layer.

## Stack

- **Next.js 16.5** App Router, Turbopack build, React 19.3
- **TypeScript 7** strict mode, `@/` path alias to `src/`
- **GSAP** (with `@gsap/react`, ScrollTrigger and Flip) for every animation: reveals, intro choreography, mobile menu clip-path, the capabilities marquee, project cover morphs, and the ticker behind the in-house springs that drive the cursor and magnetic buttons
- **Lenis** smooth wheel scroll on desktop (native touch on mobile)
- **Tailwind CSS 4** plus a small hand-written layer in `src/app/globals.css`
- **Vitest 5.1** for unit and route specs under `tests/` (layout mirrors `src/` where helpful)
- **Playwright 1.66** for end-to-end Chromium specs under `tests/e2e/`, including contact-form success and failure smoke tests and motion checks (intro, logo, cursor, text reveals, marquee, mobile menu, cover morphs)
- **Proxy** (Next 16's renamed middleware): sets CSP on matched requests. Script-src skips nonces so static routes still hydrate; the comment at the top of `src/proxy.ts` explains the tradeoff.
- **CI** installs dependencies and Chromium with a frozen lockfile, runs the full verify pipeline, and uploads the Playwright report on failure
- **Pre-push** checks that `pnpm-lock.yaml` still matches `package.json`

## Getting started

### Requirements

- **Node.js 26.x** for local development, deployment, and CI (`package.json#engines`, `.nvmrc`, `.node-version`).
- **pnpm 12.31.0**, exactly pinned in `packageManager` and enforced with [Corepack](https://nodejs.org/api/corepack.html)

Pinning pnpm stops “works on my machine” lockfile churn from different package managers resolving deps differently. Enable Corepack once per machine; after that `pnpm` in this repo uses that pin.

Node is pinned at the major so local development and deployment use the same runtime without chasing patch drift.

### Install

```bash
fnm use            # or nvm use, asdf shell nodejs 26, etc.
corepack enable    # one-time; picks up packageManager
pnpm install       # postinstall wires the pre-push hook
```

### Environment

Copy `.env.example` to `.env.local` and fill what you need:

```bash
CONTACT_WEBHOOK_URL=         # Discord / Slack / generic (Make.com, Zapier) webhook
UPSTASH_REDIS_REST_URL=      # Optional: shared rate limit for contact
UPSTASH_REDIS_REST_TOKEN=    # Optional: shared rate limit for contact
NEXT_PUBLIC_SITE_URL=https://musabaqeel.com
```

Optional vars:

- **`CONTACT_WEBHOOK_URL`** In dev, unset means the route still returns success but doesn’t forward. In production, unset returns `503 service_unavailable` so nothing gets dropped quietly.
- **`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`** Nice to have in prod. With them, rate limiting hits Upstash Redis across serverless instances. Without, it falls back to in-memory per instance.
- **`NEXT_PUBLIC_SITE_URL`** Defaults to `https://musabaqeel.com` in `src/lib/config.ts`. Change only if your deploy origin differs.

### Run locally

```bash
pnpm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Scripts

| Script                      | Purpose                                                         |
| --------------------------- | --------------------------------------------------------------- |
| `pnpm run dev`              | Dev server with HMR (Turbopack)                                 |
| `pnpm run build`            | Production build                                                |
| `pnpm run start`            | Serve the production build                                      |
| `pnpm run lint`             | Biome check (format, lint, and import organization)             |
| `pnpm run lint:fix`         | Biome check with safe autofixes applied                         |
| `pnpm run typecheck`        | `tsc --noEmit`                                                  |
| `pnpm run test`             | Vitest run                                                      |
| `pnpm run test:e2e:install` | Install Playwright Chromium binary                              |
| `pnpm run test:e2e`         | Playwright end-to-end tests (Chromium)                          |
| `pnpm run test:e2e:headed`  | Playwright e2e in a headed browser                              |
| `pnpm run test:e2e:ui`      | Playwright e2e in interactive UI mode                           |
| `pnpm run verify:quick`     | lint + typecheck + test + build (fast local loop)               |
| `pnpm run verify`           | Full gate: `verify:quick` plus Playwright install and e2e tests |
| `pnpm run format`           | Biome format write                                              |

## Project structure

### Naming conventions

| Kind                     | Filename                   | Example                |
| ------------------------ | -------------------------- | ---------------------- |
| React component (`.tsx`) | `PascalCase.tsx`           | `MagneticButton.tsx`   |
| Hook (`.ts`)             | `useFoo.ts`                | `useCustomCursor.ts`   |
| Plain utility / module   | `kebab-case.ts`            | `scroll-navigation.ts` |
| Folder                   | `lowercase` / `kebab-case` | `main-wrapper/`        |

**Feature folders** group an entry component with its internals (helpers, hooks, constants). Flat primitives with no internals sit at the parent level. The cursor folder is a typical example:

```text
src/components/ui/cursor/
├── CustomCursor.tsx      entry, imported by app/layout.tsx
├── CursorVisual.tsx      dot + ring follower
├── useCustomCursor.ts    mouse state + ripple lifecycle
├── ring-colors.ts        ring colors + linear-light blend
└── constants.ts          sizes, states
```

### Top-level layout

```text
src/
├── app/                  Routes, layouts, OG/Twitter, sitemap, contact API
├── components/
│   ├── layout/           Site chrome: nav/, main-wrapper/, Footer.tsx
│   ├── sections/         Home page sections (Hero, Work, About, Contact, …)
│   ├── ui/               Flat primitives + feature folders (cursor/, intro/, reveal/)
│   └── work/             Case-study layout, ProjectCard, WorkSection, ProjectCoverImage
├── lib/
│   ├── contexts/         Intro + Lenis providers, SmoothScroll shell
│   ├── contact/          Validation, abuse checks, webhook
│   ├── hooks/            Cross-cutting hooks (coarse pointer, fine/hover pointer, reduced motion)
│   ├── project-data/     One module per project
│   ├── SocialImage.tsx   next/og template for OG/Twitter routes
│   └── *.ts              Config, motion tokens, scroll helpers, structured data, …
├── types/                Shared TS types + re-exports
└── proxy.ts              Content Security Policy (was middleware.ts before Next 16)

tests/                    Vitest specs mirroring src/; tests/e2e/ holds Playwright specs
vitest.config.mts         Vitest aliases and test selection; included in TypeScript checks
public/                   Favicons, fonts (Clash Display / Satoshi / Fragment Mono), project images
.githooks/pre-push        Lockfile check; enabled by postinstall
.github/workflows/ci.yml  Frozen installs, full verification, Playwright report retention
next.config.mjs           Non-CSP security headers
pnpm-workspace.yaml       pnpm install-script approvals and dependency security overrides
```

## Notable systems

- **Intro** (`src/components/ui/intro/Intro.tsx`, `src/lib/contexts/IntroContext.tsx`): ~3s splash on first load. Role words morph (Developer / Architect / Operator) through an SVG alpha filter mounted at the body (`IntroFilterDefs`) so Safari behaves. Counter animates in with per-character stagger. Exit moves the panel with `yPercent: -105` and lifts the wrapper in parallel; no clip-path, fewer browser headaches.
- **Logo** (`src/components/ui/Logo.tsx`, `src/lib/backdrop-luminance.ts`): the MA mark builds from seven clipped pieces once the intro has fully left. On hover or tap, it erases and redraws one stroke at a time, both from M to A at the same pace. It turns black over light backdrops by repainting what sits behind it onto a tiny canvas. The sampler sees background colors, gradients and same-origin `<img>` pixels, but not `background-image: url()`, video, pseudo-elements or `pointer-events: none` layers.

- **Custom cursor** (`src/components/ui/cursor/`): dot + ring follower on closed-form springs (`src/lib/spring.ts`) written straight to the DOM, `mix-blend-difference`, state from `data-cursor` and DOM walks. Click ripples use captured coords and fixed size/color; timers clean them up.

- **Text reveal** (`src/components/ui/reveal/`): `SplitText` word slides, `RevealText` fade/slide, shared scroll wiring in `text-animation.ts`. Optional `DustFilterSvg` distortion turns off on coarse pointers to spare mobile GPUs, and the filter comes off each block once its reveal finishes (`createDustTarget`).

- **Marquee** (`src/components/sections/Marquee.tsx`): each row is one looping GSAP tween that moves by exactly one copy of its items. Clones are added to fill the row at any width, the loop pauses off screen, and it stays still for reduced motion. Hovering glides both rows to a stop; tapping, clicking or pressing Enter/Space on the button that covers them holds the pause until it is pressed again. Screen readers get the items as a plain list. Its `RevealText` opts out of the dust filter (`distort={false}`), which would otherwise re-render on every frame of the reveal. Scrolling briefly speeds the rows up (`ScrollTrigger` velocity, capped), but never moves a paused one.

- **Project cover morphs** (`src/lib/project-cover-flip.ts`, `src/components/work/useProjectCoverFlip.ts`): covers are measured before the old route unmounts (card click, Back button, browser Back/Forward), then the new route's cover is resized from that box with GSAP Flip. Skipped when either end is off screen or the visitor prefers reduced motion.

- **Smooth scroll** (`src/lib/contexts/SmoothScroll.tsx`, `src/lib/smooth-scroll-helpers.ts`): Lenis on desktop wheel, native touch (`syncTouch: false`). `src/lib/scroll-navigation.ts` defaults programmatic scrolls to a bouncy `scrollEaseOut`. Nested scroll areas opt out with `data-lenis-prevent`.

- **Contact** (`src/lib/contact/`): honeypot, timing guard, Upstash-backed rate limit when configured (in-memory fallback otherwise), strict validation, and a 32 KB streaming request-body limit, then webhook delivery. The webhook auto-targets Discord, Slack, or a generic JSON consumer based on the URL, shaping each payload and respecting per-provider length limits. `submitContactRequest` applies a 15-second client timeout and maps API failures to typed, display-ready results. `tests/lib/contact/contact.test.ts` exercises the route end to end, `tests/lib/contact/submit.test.ts` covers client submission, and `tests/e2e/contact.spec.ts` covers the rendered form.
  - **Rate-limit identity and trusted proxy**: the limiter keys on the client IP, resolved in priority order from `cf-connecting-ip`, the left-most `x-forwarded-for` entry, then `x-real-ip` (see `TRUSTED_CLIENT_IP_HEADERS` in `src/lib/contact/abuse.ts`); when no IP is present it falls back to the submitter's email. These forwarding headers are client-spoofable, so the app must be deployed behind a trusted proxy/platform (e.g. Vercel) that overwrites them with the real peer address. If you deploy somewhere without that guarantee, an attacker can forge those headers to evade or poison the limiter, and the header trust order must be revisited.

- **Copy-to-clipboard email** (`src/components/ui/CopyEmail.tsx`): the contact email is a copy button with a GSAP-driven clipboard animation (the "page" tears off and an accent check draws in on the cooldown). Falls back to a legacy copy path and honors reduced motion.

- **Input affordances**: focus rings show only for keyboard users (`src/components/ui/InputModalityWatcher.tsx` toggles `data-input-modality` on `<html>`); the magnetic button effect (`MagneticButton`) is disabled on touch pointers to avoid a remount ghost; form fields use a 16px font on coarse pointers so iOS Safari does not zoom on focus.

- **Social images** (`src/lib/SocialImage.tsx`): `next/og` for the home `/opengraph-image` and `/twitter-image`, the `/work` index OG/Twitter routes, and per-project OG routes.

- **Structured data** (`src/lib/structured-data.ts`): Person + WebSite + CreativeWork JSON-LD at the layout root.

## Lockfile hygiene

- Default to `pnpm install`. If it changes `pnpm-lock.yaml`, commit that with the `package.json` change that caused it.

- CI and pre-push run `pnpm install --frozen-lockfile`. If the lockfile doesn’t match `package.json`, run `pnpm install`, commit `pnpm-lock.yaml`, push again.

## Deployment

No vendor-specific config: plain Next.js 16. Use Node 26.x, as required by `package.json#engines`. `src/proxy.ts` runs as expected on Vercel-style setups.
