import { expect, test, widget } from './fixtures';

const ALGORITHMS = ['Token bucket', 'Fixed window', 'Sliding log', 'Sliding counter'];

test('home page links to every explainer', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const main = page.getByRole('main');
  for (const title of ['Rate limiting', 'Load balancing', 'Kafka', 'RabbitMQ', 'Networking']) {
    await expect(main.getByRole('link', { name: new RegExp(`^${title}`) })).toBeVisible();
  }
  await main.getByRole('link', { name: /^Rate limiting/ }).click();
  await expect(page).toHaveURL(/rate-limiter/);
});

test('header menu reaches every topic on desktop and mobile', async ({ page, isMobile }) => {
  await page.goto('./kafka/');
  const nav = isMobile
    ? page.getByRole('navigation', { name: 'Topics menu' })
    : page.getByRole('navigation', { name: 'Topics' });
  if (isMobile) await page.locator('header details summary').click();
  await expect(nav.getByRole('link')).toHaveCount(5);
  await expect(nav.getByRole('link', { name: 'Kafka' })).toHaveAttribute('aria-current', 'page');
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
    const playground = await widget(page, 'Token bucket playground');

    const burst = playground.getByRole('button', { name: /burst/i });
    await burst.click();
    await burst.click();

    // The badge shows only the latest response, so check the running tally instead.
    await expect(playground.getByLabel(/\d+ rejected/)).not.toHaveText('✕ 0');
  });

  test('boundary scenario: fixed window lets twice the limit through', async ({ page }) => {
    const compare = await widget(page, 'Algorithm comparison');
    await compare.getByRole('radio', { name: '2×' }).click();

    // The scenario pauses itself when it is done.
    await expect(compare.getByRole('button', { name: /replay/i })).toBeVisible({ timeout: 15_000 });
    await expect(compare.getByText(/✓ 20/)).toBeVisible();
  });
});
