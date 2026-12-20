'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../preview/database.cjs');
const { handler, hash } = require('../cloudfunctions/campus/domain');
const core = require('../apps/miniprogram/services/plate');
const { report } = require('../apps/miniprogram/services/atlas');
const { list, write } = require('../apps/miniprogram/services/local');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const c = 'jinming',
  a = {
    id: 'a',
    name: '烩面',
    price: 850,
    campusId: c,
    windowName: '一号',
    venueName: '北苑',
    windowId: 'w',
    floor: '一楼',
    venueId: 'beiyuan',
    venueKind: '食堂',
  },
  b = { ...a, id: 'b', price: 300, name: '青菜' };
let storage;
beforeEach(() => {
  storage = new Map();
  global.wx = {
    getStorageSync: (k) => structuredClone(storage.get(k) ?? ''),
    setStorageSync: (k, v) => storage.set(k, structuredClone(v)),
    showToast: () => {},
  };
});
async function init(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hxf-plate-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  const store = openStore(path.join(dir, 'test.json'));
  const user = (openId) =>
    handler({
      store,
      openId,
      isAdmin: () => false,
      media: { urls: async (f) => Object.fromEntries(f.map((x) => [x, 'signed-' + x])) },
    });
  const host = user('host'),
    guest = user('guest'),
    other = user('other');
  for (const who of [host, guest, other]) await who({ action: 'login' });
  await store.put('windows', 'w', { id: 'w', venueKind: '食堂', campusId: c });
  for (const d of [
    a,
    b,
    { ...a, id: 's', venueKind: '理发店' },
    { ...b, id: 'wrong', campusId: 'minglun' },
    { ...a, id: 'nil', price: null },
  ])
    await store.put('dishes', d.id, d);
  const start = { action: 'startPair', ids: ['a', 'b'], likes: ['a'], campusId: c, budget: 1200 };
  return { store, host, guest, other, start };
}
test('tray uses cents, bounds quantities and isolates campuses and stale page writes', () => {
  const before = core.state(),
    one = core.change(before, a, 1),
    two = core.change(one, b, 1);
  assert.deepEqual([two.sum, two.count, two.left, two.amount], [1150, 2, 50, '11.50']);
  assert.throws(() => core.change(one, a, 1), /已变化/);
  assert.throws(() => core.change(two, { ...b, price: null }, 1), /标价/);
  assert.throws(() => core.change(two, { ...b, venueKind: '理发店' }, 1), /标价/);
  assert.throws(() => core.change(two, b, 21));
  const s = core.change(two, b, 1, 'a');
  assert.equal(s.rows.length, 1);
  assert.equal(s.sum, 600);
  write('campus', 'minglun');
  assert.equal(core.state().count, 0);
  assert.throws(() => core.record(s));
  assert.equal(list('meals').length, 0);
});
test('price refresh asks for reconfirmation, changed catalog and stale duplicate cannot create two meals', async (t) => {
  const { store, host } = await init(t);
  wx.cloud = { callFunction: async ({ data }) => ({ result: await host(data) }) };
  const s = core.change(core.state(), a, 1);
  await store.put('dishes', 'a', { ...a, price: 1100 });
  const updated = await core.refresh(s);
  assert.notEqual(updated.rev, s.rev);
  assert.equal(updated.sum, 1100);
  assert.equal(list('meals').length, 0);
  assert.throws(() => core.record(s));
  const checked = await core.refresh(updated);
  core.record(checked);
  assert.throws(() => core.record(checked));
  assert.equal(list('meals').length, 1);
  assert.equal(list('meals')[0].cents, 1100);
  assert.equal(core.state().count, 0);
  const active = core.change(core.state(), b, 1);
  await store.put('windows', 'w', { id: 'w', campusId: c, archived: true });
  await assert.rejects(core.refresh(active), /下架/);
  assert.equal(core.state().count, 1);
});
test('comparison sort handles zero, missing price, missing rating and dates without rewriting input', () => {
  const rows = [
    { ...a, price: null, updatedAt: 3 },
    { ...b, price: 0, score: 6 },
    { ...a, id: 'x', price: 500, score: 8 },
  ];
  for (const [key, id] of [
    ['price', 'b'],
    ['score', 'x'],
    ['date', 'a'],
  ])
    assert.equal(core.order(rows, key)[0].id, id);
  assert.equal(rows[0].price, null);
});
test('map only uses attributed records, unique window per meal, chronological first visits and leap year', () => {
  const rows = [
    { day: '2024-02-12', campusId: c, plate: [a, b], cents: 1150 },
    { day: '2024-01-31', campusId: c, dishRef: a },
    { day: '2024-02-14', campusId: c, name: '手填', cents: null },
    { day: '2024-02-14', campusId: 'minglun', name: '外校', cents: 888 },
  ];
  const r = report(rows, c, '2024-02');
  assert.equal(r.days, 2);
  assert.equal(r.count, 2);
  assert.equal(r.windows, 1);
  assert.equal(r.fresh, 2);
  assert.equal(r.spent, '11.50');
  assert.equal(r.stops[0].windows[0].first, '2024-01-31');
  assert.equal(r.stops[0].windows[0].count, 2);
  assert.equal(r.calendar.at(-1).label, 29);
  assert.equal(report(rows, c, '2025-02').calendar.at(-1).label, 28);
});
test('pair invitation rejects invalid menus, overspending, unsigned requests and nonmember choices', async (t) => {
  const { host, store, start } = await init(t);
  const anon = handler({ store, isAdmin: () => false, openId: 'anon' });
  await assert.rejects(anon(start), /登录/);
  for (const patch of [
    { ids: ['a', 's'] },
    { ids: ['a', 'wrong'] },
    { ids: ['a', 'nil'] },
    { budget: 100 },
    { ids: ['a', 'a'] },
    { likes: ['wrong'] },
    { likes: [] },
    { ids: Array(10).fill('a') },
  ]) {
    await assert.rejects(host({ ...start, ...patch }));
  }
  assert.equal(await store.count('plans', {}), 0);
});
test('pair is private, single guest wins, result is stable, menus rechecked, cancel invalidates link', async (t) => {
  const { host, store, guest, other, start } = await init(t);
  const { invite } = await host(start),
    read = { action: 'readPair', invite },
    choose = { action: 'acceptPair', invite, likes: ['a', 'b'] };
  const preview = await guest(read);
  assert.equal(preview.status, 'choose');
  assert(!('likes' in preview));
  assert(!('proof' in preview));
  assert.equal(preview.host, false);
  assert.equal((await host(read)).status, 'waiting');
  await assert.rejects(
    guest({ ...read, invite: invite.slice(0, -1) + (invite.endsWith('0') ? '1' : '0') })
  );
  await assert.rejects(guest({ ...choose, likes: ['fake'] }));
  await assert.rejects(host(choose));
  const results = await Promise.allSettled([guest(choose), other(choose)]);
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  const winner = results[0].status === 'fulfilled' ? guest : other;
  const loser = winner === guest ? other : guest;
  await assert.rejects(loser(read));
  const again = await winner({ ...choose, likes: ['b'] });
  assert.deepEqual(
    again.items.map((x) => x.id),
    ['a']
  );
  assert.deepEqual((await host(read)).items, again.items);
  assert.deepEqual((await store.get('plans', invite.slice(0, 28))).likes, []);
  await store.put('dishes', 'a', { ...a, archived: true });
  assert.deepEqual((await host(read)).items, []);
  await assert.rejects(winner({ action: 'cancelPair', invite }));
  await host({ action: 'cancelPair', invite });
  await assert.rejects(winner(read), /结束/);
});
test('expired invitations and changed prices cannot be accepted', async (t) => {
  const { host, guest, start, store } = await init(t);
  const { invite } = await host(start);
  await store.put('dishes', 'b', { ...b, price: 1300 });
  await assert.rejects(guest({ action: 'acceptPair', invite, likes: ['b'] }), /菜单/);
  const id = invite.slice(0, 28);
  await store.put('plans', id, { ...(await store.get('plans', id)), expires: Date.now() - 1 });
  await assert.rejects(guest({ action: 'readPair', invite }), /结束/);
});
test('approved contribution changes are owner-only, authentication photos cannot join impact', async (t) => {
  const { store, host, guest } = await init(t);
  const s = {
    id: 'one',
    kind: 'menu',
    status: 'approved',
    owner: hash('host'),
    campusId: c,
    venueId: 'beiyuan',
    floor: '一楼',
    windowName: '一号',
    publishedWindow: 'w',
  };
  await store.put('submissions', 'one', s);
  await store.put('revisions', 'rev', {
    id: 'rev',
    submissionId: 'one',
    old: { price: 300, name: '菜' },
    next: { name: '青菜', price: 350 },
  });
  const request = { action: 'impact', id: 'one' };
  const r = await host(request);
  assert.equal(r.changes[0].previous, 300);
  assert.equal(r.changes[0].price, 350);
  await assert.rejects(guest(request));
  for (const patch of [
    { kind: 'merchant', fileID: 'secret' },
    { status: 'pending' },
    { status: 'rejected' },
  ]) {
    await store.put('submissions', 'one', { ...s, ...patch });
    await assert.rejects(host(request));
  }
});

test('breakfast matches product and stall labels, independent of a literal breakfast query', () => {
  assert.equal(core.breakfast({ ...a, name: '咸豆浆' }), true);
  assert.equal(core.breakfast({ ...a, windowLabel: '早点铺' }), true);
  assert.equal(core.breakfast(a), false);
});
test('opening a valid invitation creates no account and price changes within budget stop a ballot', async (t) => {
  const { host, guest, start, store } = await init(t);
  const visitor = handler({ store, isAdmin: () => false, openId: 'visitor' });
  const { invite } = await host(start);
  assert.equal((await visitor({ action: 'readPair', invite })).status, 'choose');
  assert.equal(await store.count('accounts', {}), 3);
  await assert.rejects(visitor({ action: 'acceptPair', invite, likes: ['a'] }), /登录/);
  await store.put('dishes', 'a', { ...a, price: 900 });
  await assert.rejects(guest({ action: 'acceptPair', invite, likes: ['a'] }), /变化/);
});
test('a portion change triggers plate confirmation even when the price stays the same', async (t) => {
  const { host, store } = await init(t);
  wx.cloud = { callFunction: async ({ data }) => ({ result: await host(data) }) };
  const s = core.change(core.state(), { ...a, windowLabel: '一号', portion: '大碗' }, 1);
  await store.put('dishes', 'a', { ...a, portion: '小碗' });
  const fresh = await core.refresh(s);
  assert.notEqual(fresh.rev, s.rev);
  assert.equal(fresh.rows[0].portion, '小碗');
  assert.equal((await core.refresh(fresh)).rev, fresh.rev);
});
test('read-only migration ignores past meal plans and reports expired unconsumed preferences', () => {
  const { plan } = require('../scripts/migration-v080.cjs');
  const legacy = { id: 'old', owner: 'student', day: '2026-12-13' };
  const pair = {
    type: 'pair-v1',
    host: 'host',
    proof: 'example',
    expires: 1,
    ids: ['a', 'b'],
    likes: ['b'],
  };
  assert.deepEqual(plan({ plans: [legacy] }).warnings, []);
  const r = plan({ hxf_plans: [legacy, pair] });
  assert.equal(r.requiredWrites, 0);
  assert.equal(r.warnings.length, 1);
  assert.equal(pair.likes.length, 1);
});
