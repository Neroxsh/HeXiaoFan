const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
async function verify() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const open = (name) => p.goto(pathToFileURL(path.resolve(name==='index.html'?'preview':'node_modules/.hxf-render', name)).href);
    await open('try.html');
    const f = p.frameLocator('iframe');
    const click = (s) => f.locator(s).first().click();
    const has = async (s, t) => {
      await f.locator(s).filter({ hasText: t }).first().waitFor();
    };
    await f.locator('.wordmark .logo-day img').waitFor();
    const revision = new URL(await p.locator('iframe').getAttribute('src'), p.url()).searchParams.get('v');
    assert.match(revision, /^[a-f0-9]{12}$/);
    assert.equal(await f.locator('script[src^="local.js"]').getAttribute('src'), 'local.js?v=' + revision);
    async function expectArt(selector, names) {
      const icons = f.locator(selector);
      await icons.first().waitFor();
      const actual = await icons.evaluateAll(async (imgs) =>
        Promise.all(
          imgs.map(async (img) => {
            await img.decode();
            if (!img.naturalWidth) throw Error('Broken icon ' + img.src);
            return img.src.split('/').pop();
          }),
        ),
      );
      assert.deepEqual(
        actual,
        names.map((key) => 'market-' + key + '.png?v=' + revision),
      );
    }
    await expectArt('.venue .campus-toy img', ['canteen', 'hall']);
    await click('.peek');
    await click('.place');
    await has('.university','河南大学');
    assert.equal(await f.locator('.university[data-school="河南大学"]').count(),1);
    await click('.university[data-id=henu]');
    await has('.campus-choice','明伦校区');
    await click('.back-schools');
    await click('[data-mode=apply]');
    await f.locator('[data-key=school] input').fill('示例大学');
    await f.locator('[data-key=name] input').fill('东校区');
    await f.locator('[data-key=city] input').fill('示例市');
    await f.locator('[data-key=source] textarea').fill('示例大学公开简章');
    await click('[bindtap=submit]');
    await has('.request','待审核');
    await click('[data-mode=find]');
    await click('.university[data-id=henu]');
    await click('.school-row[data-id=minglun]');
    await has('.place','明伦校区');
    assert.equal(await f.locator('.venue').count(),0);
    await click('.place');
    await click('.university[data-id=henu]');
    await click('.school-row[data-id=jinming]');
    await has('.place','金明校区');
    await click('[data-id=beiyuan]');
    await has('.venue-review', '28 人评分');
    await expectArt('.venue-thumb img', ['canteen']);
    await expectArt('.market-toy img', [
      'dumpling',
      'porridge',
      'rice',
      'bun',
      'pot',
      'plate',
      'vermicelli',
      'noodle',
      'wok',
    ]);
    await click('[bindtap=venueReviews]');
    await has('.summary-link', '28 人评分');
    await has('.reviews', '靠窗');
    await click('.reply-link');
    await f.locator('.reply-field textarea').fill('谢谢分享，明天也去试试。');
    await click('[bindtap=sendReply]');
    await has('.thread', '谢谢分享，明天也去试试。');
    await has('.summary-link', '28 人评分');
    for (const score of [10, 7]) {
      await click('[data-score="' + score + '"]');
      await f.locator('.review-input textarea').fill('测试修改' + score);
      if(score===7) await click('[bindtap=toggleAuthor]');
      await has('.byline','匿名');
      assert.equal(await f.locator('.byline.private').count(),score===7?1:0);
      await click('[bindtap=submitRating]');
      await has('.reviews .row', '测试修改' + score);
      assert.match(await f.locator('.conversation .personal-score').first().innerText(),new RegExp('^'+score+'\\s*分'));
      await has('.summary-link', '29 人评分');
      await has(
        '.reviews .row:first-of-type .row-note, .reviews .row .row-note',
        score === 10 ? '栗子同学' : '匿名同学',
      );
      assert.equal(
        (
          await f
            .locator('.reviews .row')
            .filter({ hasText: '测试修改' + score })
            .innerText()
        ).includes('栗子同学'),
        score === 10,
      );
      assert.equal(await f.locator('.reviews .row').count(), score===10?4:5);
    }
    await click('#back');
    await has('.venue-review', '29 人评分');
    await has('.venue-review', '8.6 / 10');
    await click('#back');
    await click('footer [data-tab="3"]');
    await click('[bindtap=toggleRatings]');
    await click('[bindtap=openRating]');
    await has('.headline', '北苑餐厅');
    await has('.summary-link', '29 人评分');
    await has('.reviews .row', '测试修改7');
    await open('try.html');
    await click('[data-id=beiyuan]');
    await click('.window-picture[data-id=win0]');
    await click('.dish-add[data-id=d3]');
    await has('.tray-dock', '8.50');
    await click('.dish-add[data-id=d4]');
    await has('.tray-dock', '11.50');
    await click('.tray-dock');
    await has('.amount-band', '还剩 ¥0.50');
    await click('[bindtap=saveSet]');
    await click('[data-op=minus][data-id=d4]');
    await has('.big-money', '8.50');
    await click('[bindtap=undo]');
    await has('.big-money', '11.50');
    await click('[bindtap=log]');
    await has('.meal-name', '番茄鸡蛋面、凉拌黄瓜');
    await click('footer [data-tab="3"]');
    await click('[data-mode=map]');
    await has('.place-stop', '一碗烩面');
    await click('[data-mode=month]');
    await has('.atlas-metrics', '已记餐费');
    await click('#back');
    await click('footer [data-tab="0"]');
    await click('[bindtap=compare]');
    await f.locator('.lens input').fill('牛肉烩面');
    await has('.compare-head', '4 个结果');
    assert.equal((await f.locator('.choice-price').allTextContents())[0], '¥10');
    await click('[data-key=score]');
    assert.equal((await f.locator('.choice-price').allTextContents())[0], '¥12');
    await click('#back');
    await click('[bindtap=mates]');
    await click('.ballot-dish');
    const name = await f.locator('.picked .row-title').innerText();
    await click('[bindtap=send]');
    await click('.invitation .primary');
    await click('dialog button');
    await has('.mates', '选你想吃的');
    const cards = f.locator('.ballot-dish');
    for (let i = 0; i < (await cards.count()); i++) await cards.nth(i).click();
    await click('[bindtap=send]');
    await has('.mates .row', name);
    await click('#back');
    await has('.mates .row', name);
    await open('app.html');
    await p.waitForSelector('.wordmark');
    await p.mouse.move(320, 110);
    await p.mouse.down();
    await p.mouse.move(214, 110, { steps: 7 });
    await p.mouse.up();
    await p.waitForSelector('.spring .street');
    await p.locator('[data-id=shop1]').click();
    await p.waitForSelector('.products');
    assert.equal(await p.locator('.products .product').count(), 3);
    assert.equal(await p.locator('.submission-image').count(), 0);
    await open('app.html');
    const tap = (s) => p.locator(s).first().click();
    await tap('footer [data-tab="1"]');
    await tap('.trip-link');
    await p.waitForSelector('[data-mode=map].on');
    await tap('#back');
    await tap('footer [data-tab="0"]');
    await tap('[bindtap=foodRank]');
    const shelf = p.locator('.board-scroll');
    await shelf.hover();
    await p.mouse.wheel(0, 180);
    await p.waitForFunction(() => document.querySelector('.board-scroll').scrollLeft > 0);
    await p.mouse.wheel(0, -180);
    await tap('.board-choice[data-key=popular]');
    const counts = await p.locator('.rank-entry .support').allTextContents();
    assert(counts.length >= 2 && counts.every((x, i) => !i || parseInt(counts[i - 1]) >= parseInt(x)));
    await tap('.board-choice[data-key=budget]');
    const prices = await p.locator('.rank-entry .chart-price').allTextContents();
    assert(prices.length >= 1 && prices.every((x) => parseFloat(x.slice(1)) <= 10));
    await tap('.board-choice[data-key="面食"]');
    assert.equal(await p.locator('.rank-entry').count(), 2);
    assert((await p.locator('.rank-entry .row-title').allTextContents()).every((x) => /面|米线/.test(x)));
    await tap('[data-kind=window]');
    await p.waitForSelector('.rank-entry');
    assert.equal(await p.locator('.rank-entry').count(), 3);
    await tap('#back');
    await tap('footer [data-tab="2"]');
    assert.equal(await p.locator('.build-action').count(), 3);
    await tap('[data-area=window]');
    await tap('[bindtap=add][data-kind=window]');
    await p.waitForSelector('.number-field');
    assert.match(await p.locator('.number-field').innerText(),/选择编号/);
    await tap('.number-field');
    assert.equal(await p.locator('.numbers .slot').count(),100);
    assert.equal(await p.locator('.slot.unavailable[data-n="4"]').count(),1);
    await p.locator('.number-board').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    const sizes=await p.locator('.slot.available view,.slot.available wx-view').first().evaluate(el=>{
      const r=el.getBoundingClientRect();return [r.width,r.height,getComputedStyle(el).backgroundColor]
    });
    assert(Math.abs(sizes[0]-sizes[1])<1);
    assert.equal(sizes[2],'rgb(214, 243, 229)');
    await tap('.slot[data-n="12"]');
    assert.match(await p.locator('.number-field').innerText(),/12/);
    await tap('.number-field');
    await tap('.no-number');
    assert.match(await p.locator('.number-field').innerText(),/无编号/);
    await tap('#back');
    await tap('#back');
    await tap('[data-area=menu]');
    await tap('.window-choice[data-id=win0]');
    await p.waitForSelector('.check-row');
    const oldCount = await p.locator('.check-row').count();
    assert.equal(oldCount, 6);
    await tap('.check-row .danger');
    assert.equal(await p.locator('.check-row').count(), 5);
    await tap('[bindtap=undoRow]');
    assert.equal(await p.locator('.check-row').count(), 6);
    await tap('#back');
    await tap('#back');
    await tap('[data-area=place]');
    await tap('[bindtap=changeFloor][data-floor="二楼"]');
    assert((await p.locator('[data-field=floor]').innerText()).includes('二楼'));
    await tap('[data-field=floor]');
    const label = p.locator('.name-panel input');
    assert((await p.locator('.name-caption').innerText()).includes('二楼'));
    await label.fill('二层');
    await tap('.name-actions [bindtap=closeName]');
    assert((await p.locator('[data-field=floor]').innerText()).includes('二楼'));
    await tap('#back');
    await tap('[data-area=window]');
    await tap('.window-choice[data-id=win0]');
    await tap('[bindtap=change]');
    await tap('[data-op=move]');
    await tap('[bindtap=level][data-floor="二楼"]');
    await p.waitForSelector('.journey .levels .on[data-floor="二楼"]');
    await tap('#back');
    await tap('footer [data-tab="0"]');
    await tap('[data-id=beiyuan]');
    await p.waitForSelector('.venue-thumb.morph-in');
    await p.mouse.move(300, 365);
    await p.mouse.down();
    await p.mouse.move(162, 365, { steps: 9 });
    await p.mouse.up();
    await p.waitForSelector('.dish-grid');
    await tap('[data-mode=windows]');
    await tap('.window-picture[data-id=win0]');
    assert.equal(await p.locator('.photo-space').count(), 1);
    await tap('.product');
    await p.waitForSelector('.photo-space');
    assert.match(await p.locator('.photo-space').innerText(),/上传菜品主图/);
    assert.equal(await p.locator('.photo-space .camera-symbol').count(),1);
    await tap('.photo-space');
    await p.waitForSelector('[bindtap=pick] .camera-symbol');
    assert.match(await p.locator('[bindtap=pick]').first().innerText(),/上传菜品主图/);
    await open('index.html');
    const keys = await p.locator('nav button').evaluateAll((a) => a.map((b) => b.dataset.id));
    for (const key of keys) {
      await p.evaluate((k) => document.querySelector('nav [data-id="' + k + '"]').click(), key);
      await p.waitForFunction((k) => document.querySelector('img').src.includes('/' + k + '.png'), key);
      await p.evaluate(() => document.querySelector('img').decode());
    }
    assert.deepEqual(errors, []);
    console.log(
      'Verified tray, log, atlas, compare, host, friend, vote, profile, swipe, shop and',
      keys.length,
      'gallery images',
    );
  } finally {
    await browser.close();
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
