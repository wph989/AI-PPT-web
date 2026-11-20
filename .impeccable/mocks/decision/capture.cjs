const { chromium } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const name of ['focused', 'library', 'balanced']) {
    await page.goto('file:///' + path.resolve(__dirname, name + '.html').replaceAll('\\', '/'));
    await page.screenshot({ path: path.join(__dirname, name + '.png'), fullPage: true });
    console.log(name, await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })));
  }
  await page.goto('http://127.0.0.1:7864/');
  fs.writeFileSync(path.join(__dirname, 'decision-dom.html'), await page.content(), 'utf8');
  await browser.close();
})();
