const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const fs = require('node:fs');
const { encode } = require('./market.cjs');
async function build() {
  const names = ['peek','duo','love','write','map','lunch','inspect','camera','wave'];
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await b.newPage();
    await page.goto(pathToFileURL(resolve('design/fantuan.png')).href);
    for (const [i, key] of names.entries()) {
      const data = await page.evaluate(async (i) => {
        const image = document.images[0];
        await image.decode();
        const x = [0, 405, 837, 1254],
          y = [0, 397, 809, 1254],
          col = i % 3,
          row = Math.floor(i / 3);
        const source = document.createElement('canvas');
        source.width = source.height = 1254;
        const ctx = source.getContext('2d');
        ctx.drawImage(image, 0, 0, 1254, 1254);
        // Extract a clean eye layer for independent pupil travel in the home header.
        if(i===0) {
          ctx.drawImage(image,147,217,28,36,185,217,28,36);
          ctx.drawImage(image,261,217,28,36,227,217,28,36);
        }
        const pixels = ctx.getImageData(0, 0, 1254, 1254).data;
        let left = x[col + 1],
          right = x[col],
          top = y[row + 1],
          bottom = y[row];
        for (let v = y[row]; v < y[row + 1]; v++)
          for (let u = x[col]; u < x[col + 1]; u++) {
            if (pixels[4 * (v * 1254 + u) + 3] < 135) continue;
            left = Math.min(left, u);
            right = Math.max(right, u);
            top = Math.min(top, v);
            bottom = Math.max(bottom, v);
          }
        if(!i) console.log({left,right,top,bottom});
        const width = i === 0 ? 186 : i === 1 ? 158 : 128;
        const height = Math.round((width * (bottom - top + 6)) / (right - left + 6));
        const cell = document.createElement('canvas');
        cell.width = width;
        cell.height = height;
        const dest = cell.getContext('2d');
        dest.imageSmoothingQuality = 'high';
        dest.drawImage(source, left - 3, top - 3, right - left + 6, bottom - top + 6, 0, 0, width, height);
        const bytes = dest.getImageData(0, 0, width, height).data;
        let str = '';
        for (let n = 0; n < bytes.length; n += 8192)
          str += String.fromCharCode(...bytes.subarray(n, n + 8192));
        return { width, height, rgba: btoa(str) };
      }, i);
      const png = encode(data);
      fs.writeFileSync('apps/miniprogram/assets/fan-' + key + '.png', png);
      console.log(key, data.width, data.height, png.length);
    }
  } finally {
    await b.close();
  }
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
