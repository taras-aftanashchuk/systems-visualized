# Systems, Visualized

Interactive explainers for backend systems. Live at https://taras-aftanashchuk.github.io/systems-visualized/

| Topic          | What you can play with                                                                  |
| -------------- | --------------------------------------------------------------------------------------- |
| Rate limiting  | token bucket, fixed window, sliding log and sliding counter, side by side               |
| Load balancing | round robin, random, least connections, power of two choices; latency vs utilization    |
| Kafka          | key → partition (real murmur2), consumer groups, rebalancing, lag, hot keys             |
| RabbitMQ       | direct, fanout and topic exchanges; work queues with and without prefetch               |
| Networking     | OSI vs TCP/IP, encapsulation layer by layer, a TCP connection with loss and retransmits |

Every demo runs on small, tested TypeScript engines, and the same code is shown on the page.

## Run it locally

Requires **Node 22.23+**.

```bash
npm install
npm run dev          # http://localhost:4321
npm run verify       # lint + type check + tests (what CI runs)
npm run build        # static build in dist/
npm run preview      # serve dist/ locally
```

Other scripts: `npm run test:e2e` (Playwright, desktop + mobile; first run `npx playwright install chromium`),
`npm run test:watch`, `npm run format`, `npm run lint`, `npm run check`.

Working with an AI coding agent? Project rules live in [`AGENTS.md`](AGENTS.md) (`CLAUDE.md` points to it), and
`.claude/skills/new-visualization` walks through adding a new topic.

## Stack

Astro 7 (static pages, React islands) · React 19 · MDX · Tailwind CSS 4 · Motion · Radix UI primitives ·
lucide-react icons · Vitest · ESLint + Prettier.

## Project layout

```
src/
  lib/
    ratelimit/        # token bucket, fixed window, sliding log, sliding counter (+ tests)
    loadbalancing/    # round robin, random, least connections, power of two choices, queueing math (+ tests)
    kafka/            # murmur2 partitioner, range assignor (+ tests)
    rabbitmq/         # exchange routing (+ tests)
    net/              # layers and headers, TCP sequence/ACK/retransmit model (+ tests)
    sim/              # store base classes, virtual-clock simulations, seeded RNG, scenarios
    topics.ts         # topic list for the header and home page
    url.ts            # base-path aware links
  components/
    ui/               # button, segmented control (Radix ToggleGroup), slider (Radix Slider)
    viz/
      useSimulation.ts  # useSimulation (store → React) and usePlayback (animation loop)
      PlaybackBar.tsx   # shared card frame, playback controls, legend
      ratelimit/ loadbalancing/ kafka/ rabbitmq/ net/   # the widgets for each topic
    SiteHeader.astro    # sticky header with the topics menu
    TableOfContents.astro  # sticky "On this page" sidebar / mobile dropdown
  layouts/            # Base + Article
  pages/
    index.astro       # home
    rate-limiter.mdx, load-balancing.mdx, kafka.mdx, rabbitmq.mdx, networking.mdx
  styles/global.css   # Tailwind + design tokens (light/dark)
.github/workflows/deploy.yml
```

## How a visualization is built

1. **Engine** (`src/lib/<topic>/`): plain TypeScript, no DOM. Time is always passed in (`now`), never read from
   `Date.now()`, so the same class runs on a virtual clock in the browser and on a real clock on a server.
2. **Tests** next to the engine (Vitest). They check the guarantees the article claims.
3. **Simulation** (`src/lib/sim/`): feeds requests or messages into engines on a virtual clock with a seeded RNG.
   It is an external store (`subscribe` / `getVersion`), so scenarios replay exactly and the UI can pause and slow down.
4. **Island** (`src/components/viz/<topic>/`): `useSimulation` subscribes to the store, `usePlayback` advances it every
   animation frame while it is on screen, and the component draws the state with SVG.
5. **Article** (`src/pages/<topic>.mdx`): text plus `<div class="viz"><Component client:visible /></div>`.
   `##` headings appear in the table of contents automatically.

## Deploy to GitHub Pages

1. Create a GitHub repo and push this project to the `main` branch.
2. In the repo, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push and pull request runs lint, type check and tests; pushes to `main` then build and deploy.

The workflow sets the URL from the repo name:

| Repo name                                | Site URL                                        |
| ---------------------------------------- | ----------------------------------------------- |
| `<owner>.github.io`                      | `https://<owner>.github.io/`                    |
| anything else, e.g. `systems-visualized` | `https://<owner>.github.io/systems-visualized/` |

GitHub Pages limits worth knowing: 1 GB published site, soft 100 GB/month bandwidth, 10-minute deploy timeout,
and on a free account the repo must be public.
