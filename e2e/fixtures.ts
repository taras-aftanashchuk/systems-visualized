import { test as base, expect, type Page } from '@playwright/test';

/** Every page test fails if the browser logs an error or throws. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
      page.on('pageerror', (err) => errors.push(err.message));
      await use(errors);
      expect(errors, 'browser console errors').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Scroll a widget (a labelled region) into view and wait until React has
 * hydrated it. Widgets use `client:visible`, and Astro removes the island's
 * `ssr` attribute once hydration is done; interacting earlier is lost.
 */
export async function widget(page: Page, name: string, nth = 0) {
  const region = page.getByRole('region', { name, exact: true }).nth(nth);
  await region.scrollIntoViewIfNeeded();
  await expect(region.locator('xpath=ancestor::astro-island[1]')).not.toHaveAttribute('ssr');
  return region;
}

export { expect };
