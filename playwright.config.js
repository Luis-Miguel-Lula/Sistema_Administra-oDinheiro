const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests-e2e",
  timeout: 60000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    headless: true,
    channel: "chrome",
    actionTimeout: 5000,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: "tablet",
      use: { viewport: { width: 768, height: 1024 } },
    },
    {
      name: "mobile",
      use: { viewport: { width: 360, height: 780 } },
    },
  ],
});
