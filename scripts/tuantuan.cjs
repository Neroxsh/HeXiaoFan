// Export cells from the original transparent toy atlas. The source stays outside the WeChat package.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const keys = [
  'spoon',
  'love',
  'star',
  'sound',
  'cup',
  'dice',
  'bowl',
  'heart',
  'fruit',
  'barber',
  'store',
  'snack',
  'tray',
  'duo',
  'book',
  'camera',
];
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage();
    await p.goto(pathToFileURL(path.resolve('design/tuantuan.png')).href);
    for (const [i, key] of [...keys, 'spoon-tab'].entries()) {
      const data = await p.evaluate(async (i) => {
        const img = document.images[0];
        await img.decode();
        const n = i === 0 ? 180 : i === 6 || i === 16 ? 80 : i < 4 ? 136 : i === 13 ? 118 : 88;
        if (i === 16) i = 0;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = n;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        const x = [6, 320, 625, 933][i % 4],
          y = [5, 319, 625, 940][Math.floor(i / 4)];
        ctx.drawImage(img, x, y, 311, 311, 0, 0, n, n);
        return canvas.toDataURL('image/png').split(',')[1];
      }, i);
      fs.writeFileSync((['spoon','love','star','sound','duo'].includes(key)?'design/legacy/':'apps/miniprogram/assets/')+'felt-' + key + '.png', Buffer.from(data, 'base64'));
    }
    await p.goto(pathToFileURL(path.resolve('design/soft-tools.png')).href);
    const tools = ['pin', 'layers', 'awning', 'pencil', 'menu', 'lens', 'badge', 'notebook', 'new'];
    for (const [i, key] of tools.entries()) {
      const data = await p.evaluate(async (i) => {
        const img = document.images[0];
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 80;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, [0, 412, 830][i % 3], [0, 414, 833][Math.floor(i / 3)], 414, 414, 0, 0, 80, 80);
        return canvas.toDataURL('image/png').split(',')[1];
      }, i);
      fs.writeFileSync((['spoon','love','star','sound','duo'].includes(key)?'design/legacy/':'apps/miniprogram/assets/')+'felt-' + key + '.png', Buffer.from(data, 'base64'));
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
