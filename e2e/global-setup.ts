import { execSync } from 'node:child_process';

export const PORT = 4322;
const URL = `http://localhost:${PORT}`;

/**
 * Build the site and serve dist/ with `astro preview --background`.
 * (Astro 7 backgrounds the preview server on its own when an AI agent runs it,
 * so we always run it that way and stop it in the returned teardown.)
 */
export default async function globalSetup() {
  const run = (cmd: string) => execSync(cmd, { stdio: 'inherit' });

  if (!process.env.E2E_SKIP_BUILD) run('npx astro build');
  run(`npx astro preview --background --port ${PORT}`);

  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(URL)).ok) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error(`Preview server did not start at ${URL}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return () => run('npx astro preview stop');
}
