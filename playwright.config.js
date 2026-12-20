// End-to-end tests run against index.html opened directly from disk (file://) — no server needed.
const { defineConfig } = require('@playwright/test');
const path = require('path');
module.exports = defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'file://' + path.resolve(__dirname, 'index.html').replace(/\\/g, '/'),
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
    trace: 'retain-on-failure'
  },
  projects: [
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 } } },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } }
  ]
});
