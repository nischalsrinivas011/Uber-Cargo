const { test, expect } = require('@playwright/test');
const { login, pauseClock, url, noHorizontalOverflow } = require('./helpers');

test('Canada account books an eligible load in CAD with metric units (AT-20)', async ({ page }) => {
  await login(page, 'u_alexei');
  await pauseClock(page);
  await page.click('[data-testid=book-cta]');
  await page.click('[data-demo]');
  await page.click('[data-testid=wizard-next]');
  await expect(page.locator('body')).toContainText('(cm)');
  await expect(page.locator('body')).toContainText('(kg)');
  await page.click('[data-testid=wizard-next]');
  await expect(page.locator('[data-testid=vopt-VAN]')).toContainText('CAD');
  await page.click('[data-testid=wizard-next]');
  await page.check('input[data-f=declarationAccepted]');
  await page.click('[data-testid=wizard-next]');
  await expect(page.locator('.banner.success')).toContainText('CAD');
});

test('prohibited cargo cannot be quoted; invalid dimensions show inline errors (AT-03)', async ({ page }) => {
  await login(page, 'u_jordan');
  await page.click('[data-testid=book-cta]');
  await page.click('[data-demo]');
  await page.click('[data-testid=wizard-next]');
  await page.selectOption('#cat', 'HAZARDOUS');
  await expect(page.locator('.banner.error')).toContainText('cannot be transported');
  await page.selectOption('#cat', 'RETAIL_STOCK');
  await page.fill('#ilength0', '-5');
  await page.click('[data-testid=wizard-next]');
  await expect(page.locator('#ilength0')).toHaveAttribute('aria-invalid', 'true');
});

test('payment decline scenario fails clearly and creates no shipment (AT-12)', async ({ page }) => {
  await login(page, 'u_jordan');
  await page.click('a[href="#/business/billing"]');
  await page.check('input[name=pm][value=pm_demo_decline]');
  await page.goto(url('/business/book'));
  await page.click('[data-demo]');
  for (let i = 0; i < 3; i++) await page.click('[data-testid=wizard-next]');
  await page.check('input[data-f=declarationAccepted]');
  await page.click('[data-testid=wizard-next]');
  await expect(page.locator('[data-testid=book-error]')).toContainText('declined');
  await page.goto(url('/business/shipments'));
  await expect(page.locator('body')).toContainText('No active shipments');
});

test('cancel before pickup releases the hold (AT-10)', async ({ page }) => {
  await login(page, 'u_jordan');
  await pauseClock(page);
  await page.click('[data-testid=book-cta]');
  await page.click('[data-demo]');
  for (let i = 0; i < 3; i++) await page.click('[data-testid=wizard-next]');
  await page.check('input[data-f=declarationAccepted]');
  await page.click('[data-testid=wizard-next]');
  await page.click('[data-testid=cancel-shipment]');
  await page.locator('dialog[open] [data-ok]').click();
  await expect(page.locator('[data-testid=status-headline]')).toContainText('Cancelled');
  await expect(page.locator('body')).toContainText('Hold released');
});

test('DMS partner integration: quote, create, idempotent replay and 409 conflict (AT-18)', async ({ page }) => {
  await login(page, 'u_ops');
  await page.goto(url('/ops/integrations'));
  await page.click('[data-testid=dms-quote]');
  await expect(page.locator('pre.json').first()).toContainText('DMS-PO-77812');
  await page.click('[data-testid=dms-create]');
  await expect(page.locator('.banner.success')).toContainText('source=DMS');
  const created = await page.locator('.banner.success strong').first().textContent();
  await page.click('[data-dup]');
  await expect(page.locator('.banner.success')).toContainText('Idempotent replay');
  await expect(page.locator('.banner.success strong').first()).toHaveText(created);
  await page.click('[data-conflict]');
  await expect(page.locator('.toast').last()).toContainText('409');
  await expect(page.locator('[data-testid=outbox]')).toContainText('shipment.created');
});

test('demo reset requires typed confirmation (AT-25)', async ({ page }) => {
  await login(page, 'u_ops');
  await page.goto(url('/ops/demo'));
  await page.click('[data-testid=reset-demo]');
  await page.fill('[data-testid=reset-confirm]', 'reset');
  await page.locator('dialog[open] [data-ok]').click();
  await expect(page.locator('dialog[open]')).toContainText('Type RESET');
  await page.fill('[data-testid=reset-confirm]', 'RESET');
  await page.locator('dialog[open] [data-ok]').click();
  await expect(page.locator('.toast').last()).toContainText('reset');
});

test('responsive smoke: key screens have no horizontal overflow (AT-23)', async ({ context }) => {
  const b = await context.newPage();
  await login(b, 'u_jordan');
  for (const r of ['/business', '/business/book', '/business/shipments', '/business/shipments/CGO-1001', '/business/billing', '/business/profile']) {
    await b.goto(url(r)); await b.waitForTimeout(150);
    expect(await noHorizontalOverflow(b), r).toBe(true);
  }
  const o = await context.newPage();
  await login(o, 'u_op_dana');
  for (const r of ['/operator', '/operator/earnings', '/operator/profile']) {
    await o.goto(url(r)); await o.waitForTimeout(150);
    expect(await noHorizontalOverflow(o), r).toBe(true);
  }
  const ops = await context.newPage();
  await login(ops, 'u_ops');
  for (const r of ['/ops', '/ops/demo', '/ops/analytics']) {
    await ops.goto(url(r)); await ops.waitForTimeout(150);
    expect(await noHorizontalOverflow(ops), r).toBe(true);
  }
});

test('keyboard: role entry and booking CTA are reachable and labelled', async ({ page }) => {
  await login(page, 'u_jordan');
  const cta = page.locator('[data-testid=book-cta]');
  await cta.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText('Route & timing');
  await expect(page.locator('label[for=pickup]')).toHaveText('Pickup location');
});

test('refresh: a shipment screen reloads directly without losing the simulation clock', async ({ page }) => {
  await login(page, 'u_jordan');
  await pauseClock(page);
  await page.click('[data-testid=book-cta]');
  await page.click('[data-demo]');
  await page.click('[data-testid=wizard-next]');
  await page.click('[data-testid=wizard-next]');
  await page.click('[data-testid=wizard-next]');
  await page.check('input[data-f=declarationAccepted]');
  await page.click('[data-testid=wizard-next]');
  const id = (await page.locator('h1').first().textContent()).trim();
  await page.reload();
  await expect(page.locator('h1').first()).toHaveText(id);
  await expect(page.locator('[data-testid=status-headline]')).toBeVisible();
  await expect(page.locator('.banner.error')).toHaveCount(0);
});
