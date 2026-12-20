const { chromium } = require('playwright-core');
const { openStore } = require('../preview/database.cjs');
const { hash, handler } = require('../cloudfunctions/campus/domain');
const { execute } = require('../cloudfunctions/campus/desktop');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  assert = require('node:assert/strict');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-flow-'));
process.env.LOCALAPPDATA = temp;
const store = openStore(path.join(temp, 'catalog')),
  roots = new Set([hash('root')]);
const run = handler({ store, openId: 'student', isAdmin: () => false, moderation: async () => {} });
const auth = require('../apps/admin/auth.cjs');
auth.login = async () => require('node:crypto').generateKeyPairSync('ed25519').privateKey;
const a = require('../apps/admin/server.cjs');
a.server.listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1420, height: 920 } });
  p.setDefaultTimeout(10000);
  try {
    await store.put('accounts', hash('root'), { id: hash('root'), name: '主管理员' });
    await run({ action: 'login' });
    const { id } = await run({
      action: 'submit',
      kind: 'menu',
      campusId: 'jinming',
      venueId: 'beiyuan',
      floor: '一楼',
      windowName: '1号窗口 测试',
      rows: [{ name: '白粥', price: '2' }],
    });

    const handle = 'b'.repeat(32);
    await store.put('uploads', handle, { id: handle, status: 'ready', purpose: 'menu' });
    await store.put('submissions', id, {
      ...(await store.get('submissions', id)),
      fileID: 'hxfmedia:' + handle,
      rows: [],
    });
    let retryChecked = false,
      photoRetried = false;
    const req = global.fetch;
    global.fetch = async (u, opts) => {
      if (String(u).startsWith('http://127.')) return req(u, opts);
      if (opts?.method === 'POST') {
        const signed = JSON.parse(opts.body);
        const command = JSON.parse(Buffer.from(signed.body, 'base64url').toString());
        if (command.cmd.op === 'ping' && !retryChecked) {
          retryChecked = true;
          throw new TypeError('offline', { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } });
        }
        const result = await execute(command, {
          store,
          roots,
          media: {
            urls: async (handles) =>
              Object.fromEntries(handles.map((h) => [h, 'https://test.storage.tcloudbase.com/menu'])),
          },
          cfg: { activitiesEnabled: true },
        });
        return Response.json(result);
      }
      assert.equal(u.hostname, 'test.storage.tcloudbase.com');
      if (!photoRetried) {
        photoRetried = true;
        throw new TypeError('offline', { cause: { code: 'ETIMEDOUT' } });
      }
      return new Response(fs.readFileSync('apps/miniprogram/assets/fan-lunch.png'));
    };
    p.on('dialog', (d) => d.accept());
    p.on('pageerror', (e) => console.log('browser', e.message));
    await p.goto('http://127.0.0.1:' + a.server.address().port + '/' + a.token + '/');
    await p.fill('#username', 'unit');
    await p.fill('#password', 'fixture');
    await p.click('#login button');
    const click = async (where, text) => p.locator(where).getByText(text, { exact: true }).first().click();
    const panel = async (text) => {
      await click('dialog footer', text);
      await p.locator('#modal').waitFor({ state: 'hidden' });
      await p.waitForFunction(() => !document.querySelector('#sync').disabled);
    };
    await p.getByText('前往审核', { exact: true }).waitFor();
    await p.fill('#school', '河南大学');
    await p.selectOption('#campus', 'jinming');
    await click('nav', '场所');
    assert.equal(await p.inputValue('#campus'), 'jinming');
    assert((await p.locator('table').innerText()).includes('河南大学'));
    await p.click('#allSchools');
    await click('nav', '工作台');
    await p.getByText('前往审核', { exact: true }).click();
    await p.check('#pickAll');
    await p.click('#run');
    await p.getByText('等待 AI 读取', { exact: true }).first().waitFor();
    const jobs = require('../apps/admin/agent.cjs');
    const job = jobs.list()[0];
    assert(retryChecked);
    assert(job);
    jobs.draft(job.id, [{ name: '白粥', price: 2 }]);
    await p.getByText('核对草稿', { exact: true }).first().click({ timeout: 12000 });
    assert.equal(await p.locator('#modal textarea').inputValue(), '白粥 2');
    await p.waitForFunction(() => document.querySelector('#modal img').naturalWidth > 0);
    await panel('核对通过并发布');
    assert.equal((await store.get('submissions', id)).status, 'approved');
    assert.equal(jobs.list().length, 0);
    assert(photoRetried);
    console.log('review ok');
    await click('nav', '菜品');
    await click('table', '编辑');
    await p.locator('dialog input').last().fill('3.5');
    await click('dialog', '核对菜品');
    await panel('确认发布');
    assert.equal((await store.list('dishes', {}, { limit: 1 }))[0].price, 350);
    console.log('edit ok');
    await click('table', '下架');
    await panel('确认下架');
    await click('table', '恢复上架');
    await panel('确认恢复上架');
    await click('nav', '用户');
    await click('table', '授权管理员');
    await p.locator('.choices button').nth(0).click();
    await p.locator('.choices button').nth(0).click();
    await click('#modal footer', '确认授权');
    await p.waitForSelector('#modal .secret');
    await p.keyboard.press('Escape');
    assert.equal((await store.get('accounts', hash('student'))).desktopAdmin, true);
    await click('nav', '管理员');
    await click('table', '调整权限');
    await panel('撤销全部权限');
    assert.equal((await store.get('accounts', hash('student'))).desktopAdmin, false);
    console.log('roles ok');
    await p.fill('#school', '河南大学');
    await p.selectOption('#campus', 'jinming');
    await p.click('#assistant');
    await p.selectOption('#modal select >> nth=0', 'jinming');
    await p.selectOption('#modal select >> nth=1', 'suggest');
    await click('#modal footer', '开启授权');
    await p.getByText('结束授权', { exact: true }).waitFor();
    const bridge = require('../apps/admin/bridge.cjs');
    assert.equal((await bridge.invoke('campus_summary', {})).windows, 1);
    const first = (await bridge.invoke('dishes_list', {})).items[0];
    await bridge.invoke('propose_price', { id: first.id, price: 5 });
    await click('#modal footer', '刷新进度');
    await p.waitForSelector('.proposal');
    await p.keyboard.press('Escape');
    console.log('bridge ok');
    await click('nav', '窗口');
    await p.click('#switchView');
    await p.click('#tiles button');
    await p.keyboard.press('Escape');
    await p.click('#switchView');
    await click('table', '删除');
    await p.fill('dialog input', '1号窗口 测试');
    await panel('永久删除');
    assert.equal(await store.count('dishes', {}), 0);
    assert.equal(await store.count('windows', {}), 0);
    console.log('delete ok');
  } catch (e) {
    console.log(
      'ERROR',
      String(e.message)
        .replace(/http\S+/g, '')
        .slice(0, 280),
      await p.locator('#state').textContent(),
      await p
        .locator('#modal .warn')
        .textContent({ timeout: 1000 })
        .catch(() => '-'),
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
    a.server.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
