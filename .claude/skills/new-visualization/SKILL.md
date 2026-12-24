---
name: new-visualization
description: Add a new topic to Systems, Visualized (e.g. Kafka consumer groups, RabbitMQ routing, circuit breaker) with a tested engine, a simulation, interactive React widgets and an MDX article in the house structure.
---

# Add a new visualization topic

Read `AGENTS.md` first; its rules apply to every step. Reference implementations:

- Rate limiter (variants side by side): `src/lib/ratelimit`, `src/lib/sim/rateLimitSim.ts`, `src/pages/rate-limiter.mdx`.
- Kafka (stepped simulation with knobs): `src/lib/kafka`, `src/lib/sim/kafkaSim.ts`, `src/pages/kafka.mdx`.
- Networking (precomputed trace + replay): `src/lib/net`, `src/lib/sim/replay.ts`, `src/pages/networking.mdx`.

## 1. Pin down the model

Before writing code, write down in a few lines:

- The entities and their state (e.g. Kafka: topic, partitions, offsets, consumers, group assignment).
- The operations and their exact rules (e.g. "a key always maps to the same partition").
- The guarantees the article will claim. Each becomes a test.
- 2–4 scenarios worth showing (e.g. "kill a consumer → rebalance", "hot key → one busy partition").

If a rule is uncertain, check the official docs of the real system instead of guessing.

## 2. Engine: `src/lib/<topic>/`

- Pure TypeScript classes behind a small interface, like `RateLimiter`.
- Time passed in as whole-ms `now`; integers instead of float tolerances; seeded randomness only.
- `index.ts` exports the classes, a factory, and a metadata list (`id`, `name`, `summary`) like `ALGORITHMS`.

## 3. Tests: `src/lib/<topic>/<topic>.test.ts`

- One test per guarantee from step 1, plus property-style tests over many seeded random inputs.
- Run `npx vitest run src/lib/<topic>` until green.

## 4. Simulation: `src/lib/sim/<topic>Sim.ts` (+ scenarios, + test)

- Extend `SimStore` (or `SteppedSim` for fixed whole-ms steps) from `src/lib/sim/store.ts`; it holds all settings.
- Events are processed in time order and stamped with whole-ms times.
- Keep bounded history for drawing (`historyMs`).
- Test determinism: same seed and different frame sizes give identical results.

## 5. Widgets: `src/components/viz/<topic>/`

- A playground (one thing, many knobs) and, if variants exist, a side-by-side comparison.
- Structure: `VizCard label="…"` → header (picker + one-line summary) → state view → SVG drawing → `PlaybackBar`.
- `useSimulation(() => createSim())` + `usePlayback(sim, ref, { playing, speed })`. Controls from `components/ui`,
  icons from `lucide-react`, colors from theme tokens.
- Draw with SVG at 1:1 pixel scale; make sure it works at 390 px wide.

## 6. Article: `src/pages/<topic>.mdx`

- Frontmatter: `layout: ../layouts/Article.astro`, `title`, `kicker`, `description`, `updated`.
- Order: short intro → shared interface / overview table → one `##` section per variant (How it works → Try it →
  `<CodeDetails>` → `<Tradeoffs>`) → side by side → which one to use → production notes.
- Add the topic to `src/lib/topics.ts`: the header menu and the home page cards are built from it.

## 7. E2E: `e2e/topics.spec.ts` (or `e2e/<topic>.spec.ts`)

- Page loads without console errors (the shared fixture checks this).
- Each section has its parts; get each widget with `widget(page, label)` from `e2e/fixtures.ts` (waits for hydration).
- One interaction per widget that proves the main point of the article.

## 8. Verify

```bash
npm run format && npm run verify && npm run test:e2e
```

Then look at the page at desktop and mobile widths, in light and dark mode, and fix anything cramped or unreadable.
