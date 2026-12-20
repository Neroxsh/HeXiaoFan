'use strict';
const { chromium } = require('playwright-core');

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtPrice(p) {
  if (p == null || p === '') return '';
  const s = String(p).trim();
  if (!s) return '';
  return /元|起|\/|个|份|斤|串|杯|盒|碗/.test(s) ? s : s + '元';
}

function parseWindowMeta(windowName) {
  const raw = String(windowName || '').trim();
  const m = raw.match(/^0*(100|[1-9]\d?)\s*(?:号(?:窗口)?|[.．、·\-]|$)\s*[.．、·\-]?\s*(.*)$/);
  if (m && m[2]) return { windowNumber: m[1], title: m[2].replace(/[,，]+/g, ' · ').trim() };
  if (m) return { windowNumber: m[1], title: raw };
  return { windowNumber: '', title: raw.replace(/[,，]+/g, ' · ').trim() || '特色窗口' };
}

function buildPosterFromRows({ school = '河南大学', venueName = '', floor = '', windowName = '', dishes = [] } = {}) {
  const { windowNumber, title } = parseWindowMeta(windowName);
  const sized = new Map();
  const order = [];
  for (const d of dishes || []) {
    const rawName = String(d?.name || '').trim();
    if (!rawName) continue;
    const priceText = fmtPrice(d.price);
    const sm = rawName.match(/^(.+?)\s*[（(]\s*(小碗|大碗|中碗|小份|大份|常规)\s*[)）]$/);
    if (sm && ['小碗', '大碗'].includes(sm[2])) {
      const base = sm[1].trim();
      if (!sized.has(base)) {
        const entry = { type: 'pair', name: base, small: '', big: '' };
        sized.set(base, entry);
        order.push(entry);
      }
      const entry = sized.get(base);
      if (sm[2] === '小碗') entry.small = priceText;
      else entry.big = priceText;
    } else {
      order.push({ type: 'single', name: rawName, price: priceText });
    }
  }
  const hasPairs = order.some((x) => x.type === 'pair');
  const rows = order.map((x) =>
    x.type === 'pair'
      ? { name: x.name, prices: [x.small, x.big] }
      : hasPairs
        ? { name: x.name, prices: ['', x.price] }
        : { name: x.name, price: x.price },
  );
  const sectionTitle = [venueName, floor].filter(Boolean).join(' · ') || '窗口菜单';
  return {
    school,
    windowNumber,
    title,
    sections: [
      {
        title: sectionTitle,
        ...(hasPairs ? { columns: ['小碗', '大碗'] } : {}),
        rows,
      },
    ],
  };
}

function parseNumericPrice(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return { price: raw, unitSuffix: '' };
  const s = String(raw || '').trim();
  if (!s) return { price: null, unitSuffix: '' };
  const countMatch = s.match(/^(\d+(?:\.\d{1,2})?)\s*元\s*(\d+\s*[个只根串颗包份])$/);
  if (countMatch) {
    return {
      price: Number(countMatch[1]),
      unitSuffix: '(' + countMatch[2].replace(/\s+/g, '') + ')',
    };
  }
  const nums = (s.match(/\d+(?:\.\d{1,2})?/g) || []).map(Number).filter((n) => Number.isFinite(n));
  if (!nums.length) return { price: null, unitSuffix: '' };
  return { price: Math.min(...nums), unitSuffix: '' };
}

function extractRowsFromPoster(poster) {
  const secs = Array.isArray(poster?.columns)
    ? poster.columns.flat()
    : Array.isArray(poster?.sections)
      ? poster.sections
      : [];
  const out = [];
  const seen = new Set();
  const push = (name, price) => {
    const cleanName = String(name || '').trim();
    if (!cleanName || price == null || !Number.isFinite(Number(price))) return;
    const key = cleanName.normalize('NFKC').replace(/\s/g, '').toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ name: cleanName, price: Number(price) });
  };

  for (const sec of secs) {
    const colLabels = Array.isArray(sec?.columns) ? sec.columns : [];
    for (const r of sec?.rows || []) {
      if (!r || r.skipDb) continue;
      let base = String(r.dbName || r.name || '').trim();
      if (!base) continue;
      if (
        !r.dbName &&
        sec.dishSuffix &&
        !base.includes(sec.dishSuffix) &&
        !/面|粉|米线|汤|粥|包|蛋|饼|饺|麦|馒头|浆/.test(base)
      ) {
        base += sec.dishSuffix;
      }
      if (r.note && !base.includes(r.note)) base += '(' + String(r.note).trim() + ')';
      if (Array.isArray(r.prices)) {
        const nonEmpty = r.prices.filter((p) => String(p ?? '').trim() !== '').length;
        r.prices.forEach((rawP, i) => {
          const { price, unitSuffix } = parseNumericPrice(rawP);
          if (price == null) return;
          const col = String(colLabels[i] || '').trim();
          const label =
            nonEmpty >= 2 && col && col !== '常规' && col !== '小份'
              ? `${base}(${col})`
              : nonEmpty >= 2 && !col
                ? `${base}(${i === 0 ? '小碗' : '大碗'})`
                : base;
          push(unitSuffix && !label.includes(unitSuffix) ? label + unitSuffix : label, price);
        });
      } else {
        const { price, unitSuffix } = parseNumericPrice(r.price);
        if (price != null) {
          push(unitSuffix && !base.includes(unitSuffix) ? base + unitSuffix : base, price);
        }
      }
    }
    for (const a of sec?.addons || []) {
      if (!a || a.skipDb) continue;
      const base = String(a.dbName || a.name || '').trim();
      const { price, unitSuffix } = parseNumericPrice(a.price);
      if (base && price != null) push(unitSuffix && !base.includes(unitSuffix) ? base + unitSuffix : base, price);
    }
  }
  for (const f of poster?.featured || []) {
    if (!f || f.skipDb) continue;
    const base = String(f.dbName || f.name || '').trim();
    const { price, unitSuffix } = parseNumericPrice(f.price);
    if (base && price != null) push(unitSuffix && !base.includes(unitSuffix) ? base + unitSuffix : base, price);
  }
  return out;
}

function splitColumns(sections, targetCols) {
  const cols = Array.from({ length: targetCols }, () => ({ list: [], weight: 0 }));
  for (const sec of sections) {
    let best = cols[0];
    for (const c of cols) if (c.weight < best.weight) best = c;
    best.list.push(sec);
    const rowCount = (sec.rows?.length || 0) / (sec.compact ? 2 : 1);
    best.weight += 2.2 + rowCount + (sec.addons?.length ? 1.3 : 0);
  }
  return cols.map((c) => c.list).filter((l) => l.length > 0);
}

function renderSection(sec) {
  const headNote = sec.subtitle ? `<span class="sec-sub">${esc(sec.subtitle)}</span>` : '';
  const headTag = sec.tag ? `<span class="sec-tag">${esc(sec.tag)}</span>` : '';
  const colHeads =
    Array.isArray(sec.columns) && sec.columns.length
      ? `<div class="col-heads">${sec.columns.map((c) => `<span>${esc(c)}</span>`).join('')}</div>`
      : '';
  const header = `
    <div class="sec-head">
      <div class="sec-ribbon"><span>${esc(sec.title || '')}</span></div>
      ${headTag}
      ${headNote}
      ${!headTag && !headNote ? colHeads : ''}
    </div>
    ${(headTag || headNote) && colHeads ? `<div class="col-heads-row">${colHeads}</div>` : ''}`;

  const rows = sec.rows || [];
  let body = '';
  if (sec.compact) {
    body = `<div class="compact-grid">${rows
      .map(
        (r) =>
          `<div class="compact-item"><span class="name">${esc(r.name)}</span><span class="price">${esc(fmtPrice(r.price))}</span></div>`,
      )
      .join('')}</div>`;
  } else {
    body = `<div class="rows">${rows
      .map((r) => {
        const note = r.note ? `<small class="note">（${esc(r.note)}）</small>` : '';
        if (Array.isArray(r.prices)) {
          return `<div class="row"><span class="name">${esc(r.name)}${note}</span><span class="prices">${r.prices
            .map((p) => `<span class="price">${esc(fmtPrice(p))}</span>`)
            .join('')}</span></div>`;
        }
        return `<div class="row"><span class="name">${esc(r.name)}${note}</span><span class="price">${esc(fmtPrice(r.price))}</span></div>`;
      })
      .join('')}</div>`;
  }

  const addons =
    Array.isArray(sec.addons) && sec.addons.length
      ? `<div class="addons">${sec.addons
          .map((a) => `<span>${esc(a.name)} <b class="addon-price">${esc(fmtPrice(a.price))}</b></span>`)
          .join('<i class="sep">|</i>')}</div>`
      : '';

  return `<section class="sec">${header}${body}${addons}</section>`;
}

function buildPosterHtml(poster) {
  const winNum = String(poster?.windowNumber || '').trim();
  const title = String(poster?.title || '窗口菜单').trim() || '窗口菜单';
  const sections = Array.isArray(poster?.sections) ? poster.sections : [];
  const totalItems = sections.reduce((sum, s) => sum + (s.rows?.length || 0), 0);
  const cols =
    Array.isArray(poster?.columns) && poster.columns.length
      ? poster.columns
      : splitColumns(sections, sections.length >= 3 && totalItems > 18 ? 3 : sections.length === 2 ? 2 : 1);

  const titleLen = title.length;
  const titleSize = titleLen > 18 ? 50 : titleLen > 13 ? 56 : 64;
  const dense = totalItems > 28 || cols.length === 3;
  const sparse = cols.length === 1 && totalItems <= 10;
  const secSize = dense ? 25 : sparse ? 30 : 28;
  const rowSize = dense ? 23.5 : sparse ? 32 : 27;
  const compactSize = dense ? 19.5 : 23;
  const addonSize = dense ? 20 : 23;
  const featSize = dense ? 25 : 27;
  const featured = Array.isArray(poster?.featured) ? poster.featured : [];

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 980px;
    background: #fffcf5;
    color: #191919;
    font-family: "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Heiti SC", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .frame {
    margin: 10px;
    border: 3px solid #b8262d;
    border-radius: 16px;
    padding: 4px;
    background: #fffcf5;
  }
  .inner {
    border: 1.5px solid #b8262d;
    border-radius: 12px;
    padding: ${dense ? '14px 18px 14px' : '18px 22px 18px'};
    min-height: ${sparse ? '460px' : '540px'};
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: ${dense ? '10px' : '14px'};
  }
  .win-spacer {
    width: 76px;
    flex: none;
  }
  .main-title {
    flex: 1;
    text-align: center;
    color: #b8262d;
    font-size: ${titleSize}px;
    font-weight: 900;
    letter-spacing: 1.5px;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .win-badge {
    width: 76px;
    height: 76px;
    border-radius: 50%;
    background: #b8262d;
    color: #fff;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1;
  }
  .win-badge b { font-size: 35px; font-weight: 900; }
  .win-badge span { font-size: 12px; font-weight: 700; margin-top: 2px; }
  .cols {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(${cols.length}, minmax(0, 1fr));
    gap: ${cols.length === 3 ? '16px' : '26px'};
    align-items: start;
  }
  .col { display: flex; flex-direction: column; gap: ${dense ? '12px' : '16px'}; }
  .sec-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    border-bottom: 2px solid #b8262d;
    margin-bottom: ${dense ? '7px' : '9px'};
  }
  .sec-ribbon {
    background: #b8262d;
    color: #fff;
    font-size: ${secSize}px;
    font-weight: 800;
    padding: 4px 22px 5px 12px;
    clip-path: polygon(0 0, calc(100% - 13px) 0, 100% 100%, 0 100%);
    letter-spacing: 1px;
    white-space: nowrap;
  }
  .sec-sub {
    font-size: 15.5px;
    font-weight: 700;
    color: #b8262d;
    padding-bottom: 3px;
    margin-left: 6px;
    white-space: nowrap;
  }
  .sec-tag {
    font-size: 17px;
    font-weight: 800;
    color: #191919;
    padding-bottom: 3px;
    margin-left: 6px;
    white-space: nowrap;
  }
  .col-heads-row { display: flex; justify-content: flex-end; margin: -2px 0 4px; }
  .col-heads {
    display: grid;
    grid-template-columns: 74px 74px;
    gap: 6px;
    text-align: right;
    font-size: 17.5px;
    font-weight: 700;
    color: #222;
    padding-bottom: 3px;
  }
  .rows { display: flex; flex-direction: column; gap: ${dense ? '5px' : '8px'}; }
  .row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
    font-size: ${rowSize}px;
    font-weight: 700;
    line-height: 1.32;
  }
  .row .name { min-width: 0; overflow-wrap: anywhere; }
  .row .note { font-size: 17px; font-weight: 700; color: #333; }
  .row .price { flex: none; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .row .prices {
    flex: none;
    display: grid;
    grid-template-columns: 74px 74px;
    gap: 6px;
    text-align: right;
  }
  .compact-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 10px;
  }
  .compact-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 3px;
    font-size: ${compactSize}px;
    font-weight: 700;
    line-height: 1.32;
  }
  .compact-item .name { min-width: 0; overflow-wrap: anywhere; }
  .compact-item .price { flex: none; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .addons {
    margin-top: 7px;
    padding-top: 5px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: ${addonSize}px;
    font-weight: 700;
  }
  .addon-price { color: #b8262d; font-weight: 800; }
  .addons .sep { font-style: normal; color: #d8c6be; font-weight: 400; }
  .bottom {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 2px solid #b8262d;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 22px;
  }
  .feat-badge {
    background: #b8262d;
    color: #fff;
    font-size: ${featSize - 1}px;
    font-weight: 800;
    padding: 4px 16px;
    border-radius: 999px;
    letter-spacing: 1px;
  }
  .feat-item { font-size: ${featSize + 1}px; font-weight: 800; display: inline-flex; gap: 8px; align-items: baseline; }
  .feat-item b { color: #b8262d; font-weight: 900; }
</style>
</head>
<body>
  <div class="frame"><div class="inner">
    <div class="top">
      ${winNum ? '<div class="win-spacer"></div>' : ''}
      <div class="main-title">${esc(title)}</div>
      ${winNum ? `<div class="win-badge"><b>${esc(winNum)}</b><span>号窗口</span></div>` : ''}
    </div>
    <div class="cols">
      ${cols.map((col) => `<div class="col">${col.map(renderSection).join('')}</div>`).join('')}
    </div>
    ${
      featured.length
        ? `<div class="bottom"><span class="feat-badge">【尝鲜新品】</span>${featured
            .map(
              (f) =>
                `<span class="feat-item"><span>${esc(f.name)}</span><b>${esc(fmtPrice(f.price))}</b></span>`,
            )
            .join('')}</div>`
        : ''
    }
  </div></div>
</body>
</html>`;
}

let cachedBrowserPromise = null;
let idleTimer = null;

async function launchBrowser() {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {}
  }
  return chromium.launch({ headless: true });
}

async function closeBrowser() {
  clearTimeout(idleTimer);
  idleTimer = null;
  const pending = cachedBrowserPromise;
  cachedBrowserPromise = null;
  if (pending) {
    try {
      const b = await pending;
      await b.close();
    } catch {}
  }
}

function scheduleIdleClose() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    closeBrowser().catch(() => {});
  }, 120000);
  if (typeof idleTimer.unref === 'function') idleTimer.unref();
}

async function getBrowser() {
  if (!cachedBrowserPromise) {
    cachedBrowserPromise = launchBrowser().then((b) => {
      b.once('disconnected', () => {
        cachedBrowserPromise = null;
      });
      return b;
    });
    cachedBrowserPromise.catch(() => {
      cachedBrowserPromise = null;
    });
  }
  const browser = await cachedBrowserPromise;
  scheduleIdleClose();
  return browser;
}

process.once('exit', () => {
  closeBrowser().catch(() => {});
});

async function renderPoster(poster) {
  const html = buildPosterHtml(poster);
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: 980, height: 560 }, deviceScaleFactor: 1.25 });
  try {
    await page.setContent(html, { waitUntil: 'load' });
    const measured = await page.evaluate(() => Math.ceil(document.body.scrollHeight));
    const height = Math.max(540, Math.min(1360, measured));
    if (height !== 560) await page.setViewportSize({ width: 980, height });
    let buffer = await page.screenshot({ type: 'png', fullPage: true });
    let format = 'png';
    if (buffer.length > 240000) {
      format = 'jpg';
      for (const quality of [86, 78, 70, 62]) {
        buffer = await page.screenshot({ type: 'jpeg', quality, fullPage: true });
        if (buffer.length <= 240000) break;
      }
    }
    scheduleIdleClose();
    return {
      buffer,
      base64: buffer.toString('base64'),
      bytes: buffer.length,
      width: 980,
      height,
      format,
    };
  } finally {
    await page.close();
  }
}

async function compressImageFile(filePath) {
  const fs = require('node:fs'),
    path = require('node:path');
  if (typeof filePath !== 'string' || !filePath.trim()) throw Error('请提供本地图片路径');
  const abs = path.resolve(filePath.trim());
  if (!fs.existsSync(abs)) throw Error('找不到图片文件');
  const raw = fs.readFileSync(abs);
  if (!raw.length || raw.length > 15 * 1024 * 1024) throw Error('图片体积需小于 15MB');
  const isJpg = raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff;
  const isPng = raw.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if ((isJpg || isPng) && raw.length <= 420000) {
    return { buffer: raw, base64: raw.toString('base64'), bytes: raw.length, format: isJpg ? 'jpg' : 'png' };
  }
  const mime = isJpg ? 'image/jpeg' : isPng ? 'image/png' : /\.webp$/i.test(abs) ? 'image/webp' : 'image/jpeg';
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
  try {
    const dataUrl = `data:${mime};base64,${raw.toString('base64')}`;
    const outUrl = await page.evaluate(
      (src) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const max = 1200;
            const scale = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
            const w = Math.max(1, Math.round(img.naturalWidth * scale));
            const h = Math.max(1, Math.round(img.naturalHeight * scale));
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            for (const q of [0.88, 0.8, 0.72, 0.62, 0.52]) {
              const u = c.toDataURL('image/jpeg', q);
              const approx = Math.floor(((u.length - 23) * 3) / 4);
              if (approx <= 420000 || q === 0.52) return resolve(u);
            }
          };
          img.onerror = () => reject(new Error('无法读取或解码该图片'));
          img.src = src;
        }),
      dataUrl,
    );
    const b64 = String(outUrl).replace(/^data:image\/jpeg;base64,/, '');
    const buf = Buffer.from(b64, 'base64');
    if (buf.length > 480000) throw Error('图片压缩后仍过大');
    scheduleIdleClose();
    return { buffer: buf, base64: b64, bytes: buf.length, format: 'jpg' };
  } finally {
    await page.close();
  }
}

module.exports = {
  renderPoster,
  buildPosterFromRows,
  buildPosterHtml,
  extractRowsFromPoster,
  compressImageFile,
  closeBrowser,
};
