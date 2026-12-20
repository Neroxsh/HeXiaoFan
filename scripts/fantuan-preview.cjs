const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('node:url'),
  { resolve } = require('node:path'),
  { spawn } = require('node:child_process'),
  { once } = require('node:events');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    await p.goto(pathToFileURL(resolve('node_modules/.hxf-render/app.html')).href);
    await p.waitForSelector('.peek .eye');
    await p.evaluate(async () => {
      await Promise.all([...document.images].map((i) => i.decode()));
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = 0;
      }
    });
    const ff = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '15',
        '-i',
        'pipe:0',
        '-filter_complex',
        '[0:v]split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer',
        '-loop',
        '0',
        'preview/fantuan.gif',
      ],
      { windowsHide: true, stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const done = once(ff, 'exit');
    for (let i = 0; i < 135; i++) {
      await p.evaluate(
        (t) => {
          for (const a of document.getAnimations()) a.currentTime = t;
        },
        (i * 1000) / 15,
      );
      ff.stdin.write(await p.screenshot({ clip: { x: 0, y: 20, width: 390, height: 220 } }));
    }
    ff.stdin.end();
    if ((await done)[0]) throw Error('encode failed');
  } finally {
    await b.close();
  }
})();
