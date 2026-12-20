'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { project, run, tools } = require('../apps/admin/operations.cjs');
const { catalog } = require('../cloudfunctions/campus/registry');
const campusId = 'jinming';
const data = {
  plans: catalog(),
  accounts: [{ id: 'private' }],
  venues: [{ id: 'v', name: '食堂', campusId, floors: ['一楼'] }],
  windows: [{ id: 'w', campusId, venueId: 'v', floor: '一楼', windowName: '1号窗口' }],
  dishes: [
    { id: 'd', campusId, windowId: 'w', name: '面条', price: 680, version: 2 },
    { id: 'other', campusId: 'minglun', name: 'secret' },
  ],
  submissions: [
    {
      id: 's',
      campusId,
      job: 'photo',
      status: 'pending',
      owner: 'private',
      author: 'private',
      photo: 'private',
      createdAt: Date.now(),
    },
  ],
  revisions: [{ id: 'r', campusId, action: 'menu' }],
};
const d = project(data, campusId);
test('助手仅能读取选中校区，过滤身份和照片标识', () => {
  assert.doesNotMatch(JSON.stringify(d), /private|secret|minglun/);
  assert.throws(() => run(d, 'dishes_get', { id: 'other' }));
  assert.throws(() => run(d, 'windows_list', { campusId: 'minglun' }));
  assert.equal(run(d, 'campus_summary').pending, 1);
  assert.equal(run(d, 'dishes_get', { id: 'd' }).price, 6.8);
  assert.equal(run(d, 'window_slots', { id: 'v', floor: '一楼' }).available.length, 99);
});
test('每个助手工具都有对应处理函数，所有变更都返回待确认提案', () => {
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length);
  for (const t of tools) {
    const a = {};
    for (const k of t.inputSchema.required) {
      if (k === 'id')
        a.id =
          t.name.startsWith('venues_') ||
          [
            'window_slots',
            'venue_windows',
            'propose_add_window',
            'propose_add_floor',
            'propose_floor_name',
            'propose_venue_name',
          ].includes(t.name)
            ? 'v'
            : /submissions_|propose_(reject|review|queue)/.test(t.name)
              ? 's'
              : t.name === 'revisions_get'
                ? 'r'
                : /dishes_|propose_(price|dish_name|archive|restore)/.test(t.name)
                  ? 'd'
                  : 'w';
      else a[k] = k === 'price' ? 9 : k === 'floor' ? '一楼' : '新名称';
    }
    const result = run(d, t.name, a);
    assert.ok(result, t.name);
    assert.equal(!!result.proposal, t.name.startsWith('propose_'));
  }
  assert.equal(data.dishes[0].price, 680);
  assert.throws(() => run(d, 'propose_price', { id: 'd', price: -1 }));
  assert.throws(() => run(d, 'publish', {}));
});
test('旧单校区授权可读取，权限撤销后不再有效', () => {
  const access = require('../cloudfunctions/campus/access');
  assert.deepEqual(access.scopes({ desktopAdmin: true, adminCampusId: campusId }), [campusId]);
  assert.deepEqual(access.scopes({ desktopAdmin: false, adminCampusId: campusId }), []);
});
test('未获得助手授权时无法查询', () => {
  const b = require('../apps/admin/bridge.cjs').create();
  assert.throws(() => b.handle('key', data, { name: 'campus_summary' }));
});
test('助手直接上架授权仅在 publish 模式生效，且发布前校验菜品价格与 diff', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-bridge-'));
  const prev = process.env.LOCALAPPDATA;
  const bridgePath = require.resolve('../apps/admin/bridge.cjs');
  process.env.LOCALAPPDATA = tmp;
  delete require.cache[bridgePath];
  t.after(() => {
    delete require.cache[bridgePath];
    if (prev === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prev;
    fs.rmSync(tmp, { force: true, recursive: true });
  });
  const cfgPath = path.join(tmp, 'FanXiaoTuan', 'bridge.json');
  const session = { key: {}, until: Date.now() + 60000 };
  const b = require(bridgePath).create();
  for (const mode of ['read', 'suggest']) {
    b.start(session, data, campusId, mode, 12345);
    const { token } = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.throws(() => b.authorize(token, 'publish'), /直接上架/);
  }
  b.start(session, data, campusId, 'publish', 12345);
  const { token } = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(b.authorize(token, 'publish').campusId, campusId);
  assert.equal(
    b.handle(token, data, { name: 'propose_price', args: { id: 'd', price: 7 } }).state,
    '待人工确认',
  );
  b.stop();

  const { cleanPublishRows, buildMenuDiff } = require('../apps/admin/server.cjs');
  assert.throws(() => cleanPublishRows([{ name: '豆浆', price: null }]), /未定价/);
  assert.throws(
    () =>
      cleanPublishRows([
        { name: '卤蛋', price: 1 },
        { name: '卤 蛋', price: 1 },
      ]),
    /重复菜名/,
  );
  const cleaned = cleanPublishRows([
    { name: '面条', price: 6.8 },
    { name: '卤蛋', price: 1 },
  ]);
  assert.deepEqual(cleaned, [
    { name: '面条', price: '6.8' },
    { name: '卤蛋', price: '1' },
  ]);
  const diff = buildMenuDiff(
    [
      { id: 'd', name: '面条', price: 680, version: 2 },
      { id: 'x', name: '下架菜', price: 500, archived: true },
    ],
    [
      { name: '面条', price: '6.8' },
      { name: '卤蛋', price: '1' },
    ],
  );
  assert.deepEqual(diff, {
    updates: [{ name: '卤蛋', price: '1' }],
    added: 1,
    updated: 0,
    unchanged: 1,
  });
  assert.throws(
    () => buildMenuDiff([{ id: 'x', name: '下架菜', price: 500, archived: true }], [{ name: '下架菜', price: '5' }]),
    /已下架/,
  );
});

test('常驻 Agent 模式支持全部校区且无过期时间，海报渲染生成有效图2风格 JPEG', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-agent-mode-'));
  const prev = process.env.LOCALAPPDATA;
  const bridgePath = require.resolve('../apps/admin/bridge.cjs');
  process.env.LOCALAPPDATA = tmp;
  delete require.cache[bridgePath];
  t.after(() => {
    delete require.cache[bridgePath];
    if (prev === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prev;
    fs.rmSync(tmp, { force: true, recursive: true });
  });
  const cfgPath = path.join(tmp, 'FanXiaoTuan', 'bridge.json');
  const session = { key: {}, until: Date.now() + 60000 };
  const b = require(bridgePath).create();
  b.start(session, data, 'all', 'agent', 12345);
  const { token } = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(b.state(session).mode, 'agent');
  assert.equal(b.state(session).expires, null);
  assert.equal(b.isPersistent(session), true);
  assert.equal(b.authorize(token, 'agent').campusId, 'all');
  assert.equal(b.authorize(token, 'publish').mode, 'agent');
  b.stop();

  const {
    buildPosterFromRows,
    buildPosterHtml,
    extractRowsFromPoster,
    renderPoster,
    closeBrowser,
  } = require('../apps/admin/poster.cjs');
  t.after(async () => {
    await closeBrowser();
  });
  const spec = buildPosterFromRows({
    school: '河南大学',
    venueName: '教苑餐厅',
    floor: '一楼',
    windowName: '10号窗口 · 川香小面',
    dishes: [
      { name: '川香鸡丁小面(小碗)', price: 7 },
      { name: '川香鸡丁小面(大碗)', price: 8 },
      { name: '茶鸡蛋', price: 1 },
    ],
  });
  assert.equal(spec.windowNumber, '10');
  assert.equal(spec.title, '川香小面');
  const html = buildPosterHtml(spec);
  assert.doesNotMatch(html, /emblem-circle/);
  assert.match(html, /width:\s*980px/);
  assert.match(html, /32px/);
  const extracted = extractRowsFromPoster({
    columns: [
      [
        {
          title: '川香小面',
          columns: ['小碗', '大碗'],
          rows: [
            { name: '川香鸡丁小面', prices: ['7元', '8元'] },
            { name: '羊肉汤', note: '送馍', prices: ['', '15元起'] },
          ],
        },
        {
          title: '爆炒浇头面',
          dishSuffix: '浇头面',
          rows: [{ name: '辣椒炒肉', price: '11元' }],
        },
      ],
      [
        {
          title: '杂粮煎饼',
          rows: [{ name: '蒸饺', price: '1元2个' }],
          addons: [{ name: '五谷豆浆', price: '2元 / 2.5元 / 3元' }],
        },
      ],
    ],
    featured: [{ name: '五谷加糖', price: '2元' }],
  });
  assert.deepEqual(extracted, [
    { name: '川香鸡丁小面(小碗)', price: 7 },
    { name: '川香鸡丁小面(大碗)', price: 8 },
    { name: '羊肉汤(送馍)', price: 15 },
    { name: '辣椒炒肉浇头面', price: 11 },
    { name: '蒸饺(2个)', price: 1 },
    { name: '五谷豆浆', price: 2 },
    { name: '五谷加糖', price: 2 },
  ]);
  const img = await renderPoster(spec);
  const isPng = img.buffer[0] === 0x89 && img.buffer[1] === 0x50;
  const isJpg = img.buffer[0] === 0xff && img.buffer[1] === 0xd8;
  assert.ok(isPng || isJpg);
  assert.ok(img.bytes > 5000 && img.bytes <= 250000);
});

test('batch add_menu, dish_set_photo, submission_review, admin_manage and full exec_catalog ops are wired', async () => {
  const srv = fs.readFileSync(path.join(__dirname, '../apps/admin/server.cjs'), 'utf8');
  const ag = fs.readFileSync(path.join(__dirname, '../apps/admin/agent.cjs'), 'utf8');
  for (const name of ['add_menu', 'add_venue', 'delete_window', 'remove_floor', 'remove_venue', 'restore_venue', 'undo_dish', 'purge_dish', 'withdraw', 'submit_campus', 'retire_campus', 'restore_campus'])
    assert.ok(srv.includes(name) && ag.includes(name), name);
  for (const tool of ['dish_set_photo', 'submission_review', 'admin_manage'])
    assert.ok(srv.includes(tool) && ag.includes(tool), tool);
  const { compressImageFile } = require('../apps/admin/poster.cjs');
  const img = await compressImageFile(path.resolve('apps/miniprogram/assets/felt-tray.png'));
  assert.ok(img.bytes > 100 && img.bytes <= 420000);
});
