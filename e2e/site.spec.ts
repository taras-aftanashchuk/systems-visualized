import { expect, test } from './fixtures';

const ALGORITHMS = ['Token bucket', 'Fixed window', 'Sliding log', 'Sliding counter'];

test('home page links to the rate limiting explainer', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /open the explainer/i }).click();
  await expect(page).toHaveURL(/rate-limiter/);
});

test.describe('rate limiting explainer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./rate-limiter/');
  });

  test('every algorithm section has steps, a playground, code and trade-offs', async ({ page }) => {
    for (const name of ALGORITHMS) {
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: `${name} playground` })).toBeAttached();
    }
    await expect(page.getByRole('heading', { level: 3, name: 'How it works' })).toHaveCount(4);
    await expect(page.locator('details', { hasText: 'The code' })).toHaveCount(4);
    await expect(page.getByText('Good at', { exact: true })).toHaveCount(4);
  });

  test('table of contents lists every section', async ({ page, isMobile }) => {
    if (isMobile) {
      const dropdown = page.locator('details.toc');
      await dropdown.locator('summary').click();
      await expect(dropdown.getByRole('link')).toHaveCount(8);
    } else {
      await expect(page.getByRole('navigation', { name: 'On this page' }).getByRole('link')).toHaveCount(8);
    }
  });

  test('two bursts in a row get some requests rejected', async ({ page }) => {
    const playground = page.getByRole('region', { name: 'Token bucket playground' });
    await playground.scrollIntoViewIfNeeded();

    const burst = playground.getByRole('button', { name: /burst/i });
    await burst.click();
    await burst.click();

    // The badge shows only the latest response, so check the running tally instead.
    await expect(playground.getByLabel(/\d+ rejected/)).not.toHaveText('✕ 0');
  });

  test('boundary scenario: fixed window lets twice the limit through', async ({ page }) => {
    const compare = page.getByRole('region', { name: 'Algorithm comparison' });
    await compare.scrollIntoViewIfNeeded();
    await compare.getByRole('radio', { name: '2×' }).click();

    // The scenario pauses itself when it is done.
    await expect(compare.getByRole('button', { name: /replay/i })).toBeVisible({ timeout: 15_000 });
    await expect(compare.getByText(/✓ 20/)).toBeVisible();
  });
});
