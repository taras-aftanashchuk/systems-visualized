import { expect, test, widget } from './fixtures';

test.describe('Kafka', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./kafka/');
  });

  test('key partitioner matches the real Kafka mapping', async ({ page }) => {
    const calc = await widget(page, 'Key to partition');
    await calc.getByLabel('Record key').fill('user-1');
    // murmur2("user-1") → partition 2 of 6 (checked against Kafka's own test vectors in unit tests)
    await expect(calc.locator('[aria-current="true"]')).toHaveText('P2');
  });

  test('a consumer beyond the partition count sits idle', async ({ page }) => {
    const group = await widget(page, 'Kafka consumer group');
    const add = group.getByRole('button', { name: 'Add consumer' });
    for (let i = 0; i < 3; i++) await add.click(); // 2 → 5 consumers, 4 partitions
    await expect(group.getByText('idle')).toBeVisible();
    await expect(group.getByRole('status')).toContainText('Rebalancing');
  });
});

test.describe('RabbitMQ', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./rabbitmq/');
  });

  test('direct exchange drops a message nobody is bound to', async ({ page }) => {
    const direct = await widget(page, 'Direct exchange playground');
    await direct.getByRole('button', { name: 'debug', exact: true }).click();
    await expect(direct.getByText('dropped 1')).toBeVisible();
    await direct.getByRole('button', { name: 'error', exact: true }).click();
    await expect(direct.getByText('delivered 2')).toBeVisible();
  });

  test('unlimited prefetch gives every heavy task to one worker', async ({ page }) => {
    const wq = await widget(page, 'Work queue');
    await wq.getByRole('button', { name: 'Publish 10 tasks' }).click();
    await expect(wq.getByText(/^5 unacked/).first()).toBeVisible();
  });
});

test.describe('Networking', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./networking/');
  });

  test('encapsulation pads a pure ACK to the minimum frame', async ({ page }) => {
    const enc = await widget(page, 'Encapsulation');
    await enc.getByRole('radio', { name: 'Pure ACK' }).click();
    for (let i = 0; i < 3; i++) await enc.getByRole('button', { name: 'Next step' }).click();
    await expect(enc.getByText(/padded to the 64-byte minimum frame/)).toBeVisible();
  });

  test('a lost segment is recovered by fast retransmit', async ({ page }) => {
    const tcp = await widget(page, 'TCP connection');
    await tcp.getByRole('radio', { name: '2×' }).click();
    await tcp.getByRole('radio', { name: 'Lose 2nd segment' }).click();
    await expect(tcp.getByRole('cell', { name: 'fast retransmit' })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('Load balancing', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./load-balancing/');
  });

  test('round robin piles requests onto the slow server', async ({ page }) => {
    const rr = await widget(page, 'Round robin playground');
    await rr.getByRole('radio', { name: '2×' }).click();
    await expect(rr.getByLabel(/waiting on server D/)).toHaveAttribute('aria-label', /^([5-9]|\d{2,}) waiting/, {
      timeout: 15_000,
    });
  });

  test('least connections keeps the slow server queue short', async ({ page }) => {
    const lc = await widget(page, 'Least connections playground');
    await lc.getByRole('radio', { name: '2×' }).click();
    await page.waitForTimeout(6000);
    await expect(lc.getByLabel(/waiting on server D/)).toHaveAttribute('aria-label', /^[0-2] waiting/);
  });

  test('the queueing widget shows theory next to measurements', async ({ page }) => {
    const curve = await widget(page, 'Latency and utilization');
    await expect(curve.getByRole('cell', { name: '200 ms' })).toBeVisible(); // theory at 50%
    await expect(curve.getByLabel('measured average')).not.toHaveText('0 ms', { timeout: 10_000 });
  });
});
