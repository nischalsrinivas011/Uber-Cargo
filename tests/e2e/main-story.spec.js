// PRD §13.2 main interview story across Business, Operator and Operations (AT-01, AT-08, AT-16).
const { test, expect } = require('@playwright/test');
const { login, pauseClock, confirmDialog, url } = require('./helpers');

test('stock transfer: book → accept → pick up → deliver → invoice, visible in all three roles', async ({ context }) => {
  const biz = await context.newPage();
  await login(biz, 'u_jordan');
  await pauseClock(biz); // keep the 30 s offer window open while we switch tabs
  await biz.click('[data-testid=book-cta]');
  await biz.click('[data-demo]');
  await biz.click('[data-testid=wizard-next]'); // → cargo
  await biz.click('[data-testid=wizard-next]'); // → quote
  await expect(biz.locator('[data-testid=vopt-VAN]')).toContainText('$93.40 USD');
  await expect(biz.locator('[data-testid=vopt-VAN]')).toContainText('Recommended');
  await expect(biz.locator('[data-testid=vopt-PICKUP]')).toContainText('Not eligible');
  await biz.click('[data-testid=wizard-next]'); // → review
  await expect(biz.locator('[data-testid=review-total]')).toHaveText('$93.40 USD');
  await biz.check('input[data-f=declarationAccepted]');
  await biz.click('[data-testid=wizard-next]');
  await expect(biz.locator('.banner.success')).toContainText('Booking confirmed');
  const id = (await biz.locator('h1').first().textContent()).trim();
  expect(id).toMatch(/^CGO-\d+$/);

  // Operator tab: separate identity, same data.
  const op = await context.newPage();
  await login(op, 'u_op_dana');
  await expect(op.locator('[data-testid=offer-card]')).toContainText('$79.39 USD');
  await op.click('[data-testid=view-offer]');
  await op.click('[data-testid=accept-offer]');
  await expect(op.locator('[data-testid=instruction]')).toContainText('Head to pickup');
  await expect(biz.locator('[data-testid=whoami]')).toContainText('Jordan Ellis');
  await expect(op.locator('[data-testid=whoami]')).toContainText('Dana Brooks');

  // Business sees the assignment (cross-tab refresh).
  await expect(biz.locator('[data-testid=status-headline]')).toContainText('Dana Brooks accepted', { timeout: 6000 });

  await op.click('[data-testid=job-action]'); await confirmDialog(op);
  await op.click('[data-testid=job-action]'); await confirmDialog(op);
  await op.fill('[data-testid=item-count]', '3');
  for (const n of ['conditionOk', 'securedForTransport', 'withinVehicleLimits', 'parkedConfirmed']) await op.check(`form[data-pickupform] input[name=${n}]`);
  await op.click('form[data-pickupform] [data-testid=job-action]');
  await expect(op.locator('[data-testid=instruction]')).toContainText('Start the trip');
  await op.click('[data-testid=job-action]'); await confirmDialog(op);
  await expect(biz.locator('[data-testid=status-headline]')).toContainText('On the way', { timeout: 6000 });
  await op.click('[data-testid=job-action]'); await confirmDialog(op);
  // Completing without proof is rejected.
  await op.check('form[data-proofform] input[name=parkedConfirmed]');
  await op.click('form[data-proofform] [data-testid=job-action]');
  await expect(op.locator('form[data-proofform] [data-ferr]')).toContainText('recipient');
  await op.fill('[data-testid=recipient-name]', 'Sam at receiving');
  await op.check('form[data-proofform] input[name=signatureAcknowledged]');
  await op.check('form[data-proofform] input[name=itemsHandedOver]');
  await op.click('form[data-proofform] [data-testid=job-action]');
  await expect(op.locator('[data-testid=instruction]')).toContainText('Delivered');

  await expect(biz.locator('[data-testid=proof]')).toContainText('Sam at receiving', { timeout: 6000 });
  await biz.click('[data-testid=invoice-link]');
  await expect(biz.locator('[data-testid=invoice]')).toContainText('Demo — not a tax invoice');
  await expect(biz.locator('[data-testid=invoice]')).toContainText('$93.40 USD');

  const ops = await context.newPage();
  await login(ops, 'u_ops');
  await ops.goto(url('/ops/shipments/' + id));
  await expect(ops.locator('body')).toContainText('reconciled');
  await expect(ops.locator('body')).toContainText('Delivered');

  await op.goto(url('/operator/earnings'));
  await expect(op.locator('body')).toContainText(id);
});
