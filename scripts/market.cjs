// Export the 4x4 wool illustration sheet as small indexed PNGs, including alpha.
// Quantize each toy independently so the palette goes to the visible wool, not the transparent gutter.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
function int(n) {
  const data = Buffer.alloc(4);
  data.writeUInt32BE(n >>> 0);
  return data;
}
function chunk(tag, data) {
  const payload = Buffer.concat([Buffer.from(tag), data]);
  let crc = 0xffffffff;
  for (const v of payload) {
    crc ^= v;
    for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return Buffer.concat([int(data.length), payload, int(~crc)]);
}
function encode({ width, height, rgba }) {
  const src = Buffer.from(rgba, 'base64');
  const out = Buffer.alloc((width + 1) * height);
  function box(ids) {
    const low = [255, 255, 255, 255],
      high = [0, 0, 0, 0];
    for (const i of ids)
      for (let k = 0; k < 4; k++) {
        let n = src[4 * i + k];
        low[k] = Math.min(low[k], n);
        high[k] = Math.max(high[k], n);
      }
    const spans = high.map((x, i) => (x - low[i]) * (i === 3 ? 1.4 : 1));
    const span = Math.max(...spans);
    return { ids, axis: spans.indexOf(span), weight: span * Math.sqrt(ids.length) };
  }
  const all = Array.from({ length: width * height }, (_, i) => i).filter((i) => src[i * 4 + 3] > 14);
  if (all.length < width * height * 0.27) throw Error('Empty cell');
  const bins = [box(all)];
  while (bins.length < 255) {
    bins.sort((a, b) => a.weight - b.weight);
    const { ids, axis, weight } = bins.at(-1);
    if (!weight) break;
    bins.pop();
    ids.sort((i, j) => src[4 * i + axis] - src[4 * j + axis]);
    const h = ids.length >> 1;
    bins.push(box(ids.slice(0, h)), box(ids.slice(h)));
  }
  const colors = [0, 0, 0],
    opacity = [0];
  bins.forEach(({ ids }, index) => {
    const mean = [0, 0, 0, 0];
    for (const i of ids) {
      for (let k = 0; k < 4; k++) mean[k] += src[4 * i + k];
      out[i + 1 + Math.floor(i / width)] = index + 1;
    }
    colors.push(...mean.slice(0, 3).map((v) => Math.round(v / ids.length)));
    opacity.push(Math.round(mean[3] / ids.length));
  });
  const header = Buffer.concat([int(width), int(height), Buffer.from([8, 3, 0, 0, 0])]);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(colors)),
    chunk('tRNS', Buffer.from(opacity)),
    chunk('IDAT', zlib.deflateSync(out, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
async function build() {
  const names = [
    'canteen',
    'hall',
    'snack',
    'fruit',
    'barber',
    'store',
    'rice',
    'bun',
    'pot',
    'porridge',
    'dumpling',
    'plate',
    'vermicelli',
    'noodle',
    'wok',
    'tuantuan',
  ];
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await b.newPage();
    await page.goto(pathToFileURL(resolve('design/tuantuan-market.png')).href);
    for (const [i, key] of names.entries()) {
      const data = await page.evaluate(async (i) => {
        const image = document.images[0];
        await image.decode();
        const x = [0, 314, 629, 939, 1254],
          y = [0, 320, 627, 939, 1254],
          col = i % 4,
          row = i >> 2;
        const source = document.createElement('canvas');
        source.width = source.height = 1254;
        const ctx = source.getContext('2d');
        ctx.drawImage(image, 0, 0, 1254, 1254);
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
        const width = i < 2 ? 206 : i < 6 ? 178 : 160;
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
      fs.writeFileSync('apps/miniprogram/assets/market-' + key + '.png', png);
      console.log(key, data.width, data.height, png.length);
    }
  } finally {
    await b.close();
  }
}
module.exports = { encode };
if (require.main === module) build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
