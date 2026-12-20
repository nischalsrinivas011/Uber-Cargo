const INDEX = require('path').resolve(__dirname, '../../index.html').replace(/\\/g, '/');
const url = (hash) => 'file://' + INDEX + '#' + hash;
async function open(page, hash) {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(url(hash || '/'));
}
async function login(page, userId) {
  await open(page, '/');
  await page.click(`[data-login="${userId}"]`);
}
async function pauseClock(page) {
  await page.evaluate(() => UC.server.handle({ method: 'POST', path: '/api/v1/demo/public-clock', body: { action: 'pause' } }));
}
/** Click a status action, tick the "parked" confirmation in the dialog and submit. */
async function confirmDialog(page) {
  const dlg = page.locator('dialog[open]');
  const parked = dlg.locator('input[name=parkedConfirmed]');
  if (await parked.count()) await parked.check();
  await dlg.locator('[data-ok]').click();
}
async function noHorizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
module.exports = { url, open, login, pauseClock, confirmDialog, noHorizontalOverflow };
