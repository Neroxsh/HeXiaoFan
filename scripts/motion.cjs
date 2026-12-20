// Film only the real compiled pages. The small pointer ring marks test touches.
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
async function film() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const quick=process.argv.includes('--gestures');
  const fps = 24;
  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-vcodec',
      'libx264',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      'node_modules/.hxf-motion.mp4',
    ],
    { windowsHide: true, stdio: ['pipe', 'inherit', 'inherit'] }
  );
  const exit = once(ff, 'exit');
  let count = 0;
  try {
    await p.clock.install();
    await p.clock.pauseAt(new Date(Date.now() + 2000));
    await p.goto(pathToFileURL(path.resolve('node_modules/.hxf-render/app.html')).href);
    await p.evaluate(() => {
      const dot = document.createElement('i');
      dot.id = 'touchDot';
      dot.style.cssText =
        'position:fixed;z-index:500;width:28px;height:28px;border-radius:50%;background:#ffb75f60;border:1px solid #e68434;pointer-events:none;opacity:0';
      document.body.append(dot);
      window.mark = (x, y) => {
        dot.style.left = x - 14 + 'px';
        dot.style.top = y - 14 + 'px';
        dot.animate(
          [
            { opacity: 0.9, transform: 'scale(.56)' },
            { opacity: 0.56, transform: 'scale(1.15)' },
            { opacity: 0, transform: 'scale(1.48)' },
          ],
          { duration: 415 }
        );
      };
      window.starts = new WeakMap();
    });
    const shot = async (n) => {
      for (let i = 0; i < n; i++) {
        await p.clock.runFor(i % 3 === 0 ? 41 : 42);
        await p.evaluate(
          async (t) => {
            await Promise.all(Array.from(document.images).map((a) => a.decode()));
            for (const a of document.getAnimations()) {
              if (!starts.has(a)) starts.set(a, t);
              a.pause();
              a.currentTime = t - starts.get(a);
            }
          },
          (count * 1000) / fps
        );
        const buffer = await p.screenshot({ type: 'jpeg', quality: 92, timeout: 5000 });
        if (!ff.stdin.write(buffer)) await once(ff.stdin, 'drain');
        count++;
      }
    };
    async function tap(s, n = 26) {
      await p.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) throw Error('missing ' + s);
        if (el.getBoundingClientRect().bottom > innerHeight - 42 || el.getBoundingClientRect().top < 0)
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        if (r.top + r.height / 2 > innerHeight || r.bottom < 0) throw Error('offscreen ' + s + ' ' + r.top);
        mark(r.x + r.width / 2, r.y + r.height / 2);
        el.click();
      }, s);
      console.log(count, s);
      await shot(n);
    }
    if(quick){
      await shot(24);
      await p.mouse.move(292,126);
      await p.mouse.down();
      for(let i=0;i<9;i++){await p.mouse.move(292-i*4,126);await shot(1);}
      await p.mouse.up();
      await shot(20);
      await p.mouse.move(293,126);
      await p.mouse.down();
      for(let i=0;i<=14;i++){await p.mouse.move(293-i*7,126);await shot(1);}
      await p.mouse.up();
      await shot(28);
      await tap('[data-section=food]',27);
      await tap('[data-id=beiyuan]',30);
      await tap('[data-mode=dishes]',21);
      await tap('[data-mode=windows]',24);
      await tap('#back',18);
      await tap('footer [data-tab="2"]',18);
      await tap('[data-area=window]',20);
      await tap('[bindtap=add][data-kind=window]',25);
      await tap('.number-field',24);
      await tap('.slot[data-n="12"]',26);
    }else{
    await shot(35);
    await tap('.peek',26);
    await tap('.place',29);
    await tap('[data-mode=apply]',26);
    await tap('[data-mode=find]',20);
    await tap('.university[data-id=henu]',22);
    await tap('.school-row[data-id=minglun]',27);
    await tap('.place',23);
    await tap('.university[data-id=henu]',22);
    await tap('.school-row[data-id=jinming]',26);
    await tap('.skyline', 36);
    await p.mouse.move(316, 124);
    await p.mouse.down();
    for (let i = 0; i < 12; i++) {
      const x = 316 - i * 9;
      await p.mouse.move(x, 124);
      if (i % 4 === 0) await p.evaluate((x) => mark(x, 124), x);
      await shot(1);
    }
    await p.mouse.up();
    await shot(18);
    if (!(await p.locator('.spring .street').count())) throw Error('swipe failed');
    await tap('[data-id=shop1]', 26);
    await tap('#back', 15);
    await tap('[data-section=food]', 20);
    await tap('.skyline', 22);
    await tap('[data-id=beiyuan]', 24);
    await tap('#back', 19);
    await tap('[bindtap=foodRank]', 24);
    await tap('.board-choice[data-key=popular]', 22);
    await tap('.board-choice[data-key=budget]', 22);
    await tap('.board-choice[data-key="面食"]', 23);
    await tap('[data-kind=window]', 20);
    await tap('#back', 12);
    await tap('[data-id=beiyuan]', 22);
    await tap('[bindtap=venueReviews]', 20);
    await tap('.reply-link', 16);
    await p.locator('.reply-field textarea').fill('二楼靠窗的位置也不错。');
    await shot(13);
    await tap('[bindtap=sendReply]', 26);
    await tap('#back', 14);
    await tap('[data-mode=dishes]', 15);
    await tap('[data-mode=windows]', 18);
    await tap('.window-picture[data-id=win0]', 23);
    await tap('.dish-add[data-id=d3]', 18);
    await tap('.dish-add[data-id=d4]', 20);
    await tap('.tray-dock', 40);
    await tap('[bindtap=saveSet]', 18);
    await tap('[bindtap=log]', 26);
    if (!(await p.locator('.meal-name').filter({ hasText: '番茄鸡蛋面、凉拌黄瓜' }).count()))
      throw Error('missing plate');
    await tap('footer [data-tab="0"]', 16);
    await tap('[bindtap=mates]', 23);
    await tap('.ballot-dish:nth-child(1)', 11);
    await tap('.ballot-dish:nth-child(2)', 12);
    await tap('[bindtap=send]', 30);
    await tap('.invitation .primary', 13);
    await tap('dialog button', 18);
    await tap('.ballot-dish:nth-child(1)', 11);
    await tap('.ballot-dish:nth-child(2)', 12);
    await tap('[bindtap=send]', 38);
    await tap('#back', 10);
    await tap('#back', 14);
    await tap('[bindtap=shuffle]', 33);
    await tap('[data-value="12"]', 27);
    const ticket = await p.locator('.ticket').boundingBox();
    const tx = ticket.x + ticket.width * 0.5,
      ty = ticket.y + ticket.height * 0.55;
    await p.mouse.move(tx, ty);
    await p.mouse.down();
    for (let i = 0; i < 12; i++) {
      const y = ty + i * 6;
      await p.mouse.move(tx, y);
      if (i % 4 === 0) await p.evaluate(([x, y]) => mark(x, y), [tx, y]);
      await shot(1);
    }
    await p.mouse.up();
    await shot(30);

    await tap('[bindtap=favorite]', 18);
    await tap('[bindtap=openWindow]', 28);
    await p
      .locator('.score-pills')
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const rect = await p.locator('.score-pills').boundingBox();
    const x = rect.x + rect.width * 0.15,
      y = rect.y + rect.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 0; i <= 14; i++) {
      let pos = x + rect.width * 0.05 * i;
      await p.mouse.move(pos, y);
      if (i % 4 === 0) await p.evaluate(([x, y]) => mark(x, y), [pos, y]);
      await shot(1);
    }
    await p.mouse.up();
    await shot(20);
    if (!(await p.locator('.compose').count())) throw Error('drag score failed');
    await tap('[bindtap=toggleAuthor]', 22);
    await tap('[bindtap=toggleAuthor]', 18);
    await tap('#back', 10);
    await tap('#back', 15);
    await tap('footer [data-tab="1"]', 28);
    await tap('.repeat', 25);
    await tap('wx-form .primary', 36);
    if (!(await p.locator('.log-seal').count())) throw Error('save failed');
    await tap('[bindtap=scanMeal]', 22);
    await tap('[bindtap=quickFood]', 19);
    await tap('[data-grams="150"]', 26);
    await tap('#back', 12);
    await tap('footer [data-tab="2"]', 30);
    await tap('[data-area=place]', 15);
    await tap('[data-field=venue]', 25);
    await tap('[bindtap=closeName]', 13);
    await tap('#back', 12);
    await tap('[data-area=window]', 18);
    await tap('.window-choice[data-id=win0]', 20);
    await tap('[bindtap=change]', 21);
    await tap('[data-op=move]', 22);
    await tap('[bindtap=level][data-floor="二楼"]', 20);
    await tap('#back', 14);
    await tap('[data-area=menu]', 19);
    await tap('.window-choice[data-id=win0]', 22);
    await tap('.check-row .danger', 12);
    await tap('[bindtap=undoRow]', 17);
    await tap('.sheet .primary', 18);
    await p.evaluate(() => {
      const t = document.querySelector('.paste-menu textarea');
      t.value = '牛肉面 12元\n米饭 2元\n小炒肉 15元';
      t.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await shot(14);
    await tap('[bindtap=parsePasted]', 26);
    await tap('.sheet .primary', 11);
    await tap('#back', 14);
    await tap('#back', 14);
    await tap('footer [data-tab="3"]', 22);
    await tap('[data-mode=month]', 36);
    await tap('[data-mode=map]', 39);
    await tap('#back', 15);
    await tap('.profile-level', 38);
    }
    if (errors.length) throw Error(errors.join(' / '));
    console.log('frames', count);
  } finally {
    ff.stdin.end();
    await browser.close();
    const [code] = await exit;
    if (code !== 0) throw Error('FFmpeg ' + code);
  }
  require('node:fs').copyFileSync('node_modules/.hxf-motion.mp4', quick?'preview/gestures.mp4':'preview/motion.mp4');
}
film().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
