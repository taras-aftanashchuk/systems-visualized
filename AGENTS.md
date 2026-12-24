# AGENTS.md

Guidance for AI coding agents (and humans) working in this repo.

## What this is

**Systems, Visualized**: interactive explainers for backend systems (rate limiting, load balancing,
Kafka, RabbitMQ and networking), deployed as a static site to GitHub Pages. Every demo runs on small, tested TypeScript engines, and the article shows
that same code.

Stack: Astro 7 (static, React islands) · React 19 · MDX · Tailwind CSS 4 · Motion · Radix UI · lucide-react ·
Vitest · Playwright · ESLint · Prettier. Node ≥ 22.23.

## Commands

| Command            | What it does                                                |
| ------------------ | ----------------------------------------------------------- |
| `npm run dev`      | Dev server at http://localhost:4321                         |
| `npm run verify`   | Lint + type check (`astro check`) + unit tests: run always  |
| `npm run test:e2e` | Builds, serves `dist/`, runs Playwright on desktop + mobile |
| `npm run format`   | Prettier (also sorts Tailwind classes)                      |
| `npm run build`    | Static build into `dist/`                                   |

First e2e run on a machine: `npx playwright install chromium`.

**Definition of done:** `npm run verify` and `npm run test:e2e` pass, and `npm run format:check` is clean.
For visual changes, also look at the page (desktop and a ~390px-wide mobile viewport, light and dark).

## Layout

```
src/lib/<topic>/            pure engines + *.test.ts (no DOM, no React): ratelimit, loadbalancing, kafka, rabbitmq, net
src/lib/sim/                virtual-clock simulations (external stores), scenarios, seeded RNG
src/lib/sim/store.ts        SimStore / SteppedSim base classes every simulation extends
src/lib/topics.ts           the list of topics: drives the header nav and the home page cards
src/components/ui/          button, segmented control, slider, text field, categorical palette
src/components/viz/         useSimulation/usePlayback hooks, PlaybackBar + VizCard frame
src/components/viz/<topic>/ React islands for that topic
src/components/*.astro      static components: SiteHeader, TableOfContents, Tradeoffs, CodeDetails
src/layouts/                Base (html shell) and Article (TOC + column) layouts
src/pages/<topic>.mdx       one article per topic
e2e/                        Playwright tests
```

## Rules

### Engines (`src/lib`)

- Pure and deterministic. Time is always a parameter (`now`, **whole milliseconds**), never `Date.now()` inside an engine.
- **No floating-point tolerances** (`1e-9`, `Number.EPSILON`). Keep state in integers instead (see `TokenBucket`, which
  stores tokens × `windowMs`, and `SlidingCounter`, which compares `estimate × windowMs`).
- Prefer computing the result once and returning a single object over separate early returns, when both branches
  return the same shape (see `SlidingLog.tryAcquire`). Keep early returns where a branch does real extra work.
- Use the domain's own names (`limit`, `windowMs`) rather than new aliases for the same value.
- Every guarantee the article claims needs a unit test (e.g. "never more than `limit` per window",
  "a request at `retryAfterMs` is allowed, 1 ms earlier is not").

### Simulations (`src/lib/sim`)

- A simulation is an external store: `subscribe()` / `getVersion()` / `advance(dtMs)`. It is the single source of truth
  for settings (algorithm, limits, traffic); don't mirror them in React state.
- Extend `SimStore` (call `this.changed()` after a mutation). If the sim moves in fixed whole-ms steps, extend
  `SteppedSim` and implement `step(t)`: it carries fractional frame time, so results don't depend on frame rate.
  For a precomputed trace that only needs a playhead (like the TCP diagram), use `Replay`.
- Use the seeded RNG (`createRng`) so scenarios replay identically.

### Components

- **`.astro` for static content, `.tsx` for anything interactive.** React islands are used from MDX with
  `client:visible`.
- Read stores with `useSimulation(() => new Sim(...))`; drive time with `usePlayback(sim, ref, { playing, speed })`.
  No `setState` inside animation frames, no `eslint-disable` for hook deps.
- Wrap every widget in `<VizCard label="…">` (a labelled `<section>`: screen readers and e2e tests find it by name;
  in e2e, get it with `widget(page, label)` from `e2e/fixtures.ts`, which also waits for hydration)
  and use `<PlaybackBar>` for play/pause/speed/reset.
- Controls: use `components/ui` (Radix-based, keyboard accessible). Icons: `lucide-react` with `aria-hidden`.
  No hand-drawn icon SVGs.
- Colors: Tailwind theme tokens only (`text-ink-2`, `bg-ok-soft`, `fill-accent`, `stroke-deny`…), defined in
  `src/styles/global.css` for light and dark. For things told apart by colour (Kafka keys, message types) use
  `cat(i)` from `components/ui/palette.ts` (the `--cat-1..6` tokens). No hex colors in components. Inline `style` only for computed geometry.
- SVG that shows text should be drawn 1:1 with CSS pixels (see `Timeline`'s `useParentWidth`), so text stays readable
  on mobile.
- Internal links go through `url()` from `src/lib/url.ts` (GitHub Pages project sites live under `/<repo>/`).

### Articles (`src/pages/*.mdx`)

- Use the `Article` layout. `##` headings appear in the table of contents automatically; keep them short.
- Widgets go in `<div class="viz">…</div>` and share the text column width.
- When a topic has several variants (like the four rate limiters), give each the same sections, in this order:
  `### How it works` (numbered steps) → `### Try it` (prompt + locked playground) →
  `<CodeDetails code={…?raw} file="…" />` → `<Tradeoffs keeps=… pros=… cons=… />`.
- Write plainly: short sentences, concrete numbers from the demo defaults, no hype.

## Adding a new topic

Add it to `src/lib/topics.ts` (header and home page pick it up), then follow `.claude/skills/new-visualization/SKILL.md` (works as a checklist for any agent).

## Don't

- Edit generated folders: `dist/`, `.astro/`, `test-results/`, `playwright-report/`.
- Add a dependency without a clear reason; prefer what's already in `package.json`.
- Change `.github/workflows/deploy.yml` base-path logic: it derives `/` vs `/<repo>/` from the repo name.
