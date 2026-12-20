const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const { handler, hash } = require('../cloudfunctions/campus/domain');
const { openStore } = require('../preview/database.cjs');
const { execute, verifyRequest } = require('../cloudfunctions/campus/desktop');
const { sign, login } = require('../apps/admin/auth.cjs');
const { randomBytes, generateKeyPairSync } = require('crypto');
const campusId = 'jinming',
  venueId = 'beiyuan',
  floor = '一楼',
  windowName = '6号 老碗面';
async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = openStore(path.join(dir, 'db'));
  const roots = new Set([hash('root')]);
  const user = handler({ store, openId: 'student', isAdmin: () => false, moderation: async () => {} });
  await user({ action: 'login' });
  await store.put('accounts', hash('root'), { name: '管理员', id: hash('root') });
  const run = (cmd, nonce = randomBytes(16).toString('hex')) =>
    execute(
      { cmd: { confirmed: true, ...cmd }, nonce },
      { roots, store, cfg: { activitiesEnabled: true } },
    );
  return { run, user, store };
}
test('管理台拒绝非本人签名、登录错误和缺少确认', async (t) => {
  const { run } = await setup(t);
  assert.throws(
    () => verifyRequest(sign(generateKeyPairSync('ed25519').privateKey, 'demo', { op: 'ping' })),
    /授权/,
  );
  assert.equal(await login('invalid', 'invalid'), null);
  await assert.rejects(run({ op: 'submit', confirmed: false }), /确认/);
});
test('授权和撤销只作用于目标用户，保护主管理员，拒绝重放', async (t) => {
  const { run, store, user } = await setup(t);
  const id = hash('student'),
    confirmName = (await store.get('accounts', id)).name;
  const cmd = { op: 'role', id, enabled: true, campusId, confirmName };
  await assert.rejects(run({ ...cmd, id: hash('root') }), /主管理员/);
  await run(cmd, 'abc');
  await assert.rejects(run(cmd, 'abc'), /接收/);
  await user({ action: 'updateProfile', name: confirmName, desktopAdmin: false });
  assert.equal((await store.get('accounts', id)).desktopAdmin, true);
  const { isCampusAdmin } = require('../cloudfunctions/campus/desktop');
  const actor = await store.get('accounts', id);
  assert.equal(isCampusAdmin(actor, { action: 'queue', scopeCampus: campusId }), true);
  assert.equal(isCampusAdmin(actor, { action: 'reviewCampus', scopeCampus: campusId }), false);
  assert.equal(isCampusAdmin(actor, { action: 'review', scopeCampus: 'minglun' }), false);
  await run({ ...cmd, previous: campusId, enabled: false });
  assert.equal((await store.get('accounts', id)).desktopAdmin, false);
  await assert.rejects(
    user({ action: 'adminCatalog', operatorId: hash('root'), op: 'addWindow' }),
    /仅管理员/,
  );
});
test('批量菜单可断点续写，支持调价、下架、恢复和按校区删除窗口', async (t) => {
  const { run, store } = await setup(t);
  const base = { op: 'submit', campusId, venueId, floor, windowName };
  assert.equal((await run({ ...base, kind: 'window' })).status, 'approved');
  const windowId = hash([venueId, floor, windowName].join('\n'));
  const menu = { op: 'submit', kind: 'menu', campusId, windowId };
  const rows = Array.from({ length: 11 }, (_, i) => ({ name: '饭' + i, price: '1.50' }));
  await assert.rejects(run({ ...menu, campusId: 'minglun', rows }), /窗口/);
  const first = await run({ ...menu, rows });
  assert.equal(first.status, 'processing');
  await run({
    op: 'review',
    campusId,
    id: first.id,
    verdict: 'approved',
    status: 'processing',
    revision: 1,
  });
  assert.equal(await store.count('dishes', { windowId }), 11);
  await assert.rejects(run({ ...menu, rows }), /同名/);
  const d = (await store.list('dishes', { windowId }, { limit: 1 }))[0];
  const edit = { ...menu, rows: [{ dishId: d.id, version: d.version, name: d.name, price: '2.60' }] };
  assert.equal((await run(edit)).status, 'approved');
  await assert.rejects(run(edit), /变更/);
  assert.equal((await store.get('dishes', d.id)).price, 260);
  const v = { id: d.id, confirmName: d.name, windowId, campusId, version: d.version + 1 };
  await run({ ...v, op: 'deleteDish' });
  await run({ ...v, op: 'restoreDish', version: v.version + 1 });
  await run({ op: 'deleteWindow', campusId, id: windowId, confirmName: windowName });
  assert.equal(await store.count('dishes', { windowId }), 0);
});
test('投稿审核核对版本、目标与原始照片，校区可发布', async (t) => {
  const { run, user, store } = await setup(t);
  const { id } = await user({
    action: 'submit',
    kind: 'menu',
    campusId,
    venueId,
    floor,
    windowName,
    rows: [{ name: '面', price: '8' }],
  });
  const c = { op: 'review', id, campusId, verdict: 'approved', revision: 1, status: 'pending' };
  await assert.rejects(run({ ...c, revision: 2 }), /变化/);
  await run({ ...c, rows: [{ name: '汤面', price: '9' }] });
  assert.equal((await store.get('submissions', id)).status, 'approved');
  await assert.rejects(run(c), /变化/);
  const result = await run({
    op: 'submitCampus',
    school: '示例大学',
    name: '南校区',
    city: '开封',
    source: '官网公开资料',
  });
  assert.equal(result.status, 'approved');
  const snap = await run({ op: 'snapshot' });
  assert.equal(snap.result.dishes[0].name, '汤面');
  assert.equal(snap.result.plans[0].status, 'approved');
});

test('照片待审不能跳过原图核对，菜单投稿可直接补全入库', async (t) => {
  const { run, user, store } = await setup(t);
  const { id } = await user({
    action: 'submit',
    kind: 'menu',
    campusId,
    venueId,
    floor,
    windowName,
    rows: [{ name: '番茄面', price: '7' }],
  });
  await store.transaction(async (tx) => {
    const s = await tx.get('submissions', id);
    await tx.put('submissions', id, { ...s, fileID: 'hxfmedia:sample', rows: [] });
  });
  const cmd = {
    op: 'review',
    campusId,
    id,
    status: 'pending',
    revision: 1,
    verdict: 'approved',
    rows: [{ name: '鸡蛋灌饼', price: '4' }],
  };
  await assert.rejects(run(cmd), /核对投稿照片/);
  assert.equal((await store.get('submissions', id)).status, 'pending');
  await run({ ...cmd, viewed: true });
  assert.equal((await store.get('submissions', id)).status, 'approved');
  const [dish] = await store.list('dishes', { campusId }, { limit: 1 });
  assert.equal(dish.price, 400);
  assert.equal(dish.name, '鸡蛋灌饼');
});
test('仅有启动地址无法查询资料、读取私图或写入，拒绝外站 POST', async (t) => {
  const { server, token } = require('../apps/admin/server.cjs');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const url = base + '/' + token + '/';
  for (const endpoint of ['data', 'picture/any', 'write', 'read', 'refresh', 'prompt']) {
    assert.equal(
      (await fetch(url + endpoint, { method: 'POST', headers: { origin: base, 'X-Desk': '1' } })).status,
      401,
    );
  }
  assert.equal(
    (
      await fetch(url + 'login', {
        method: 'POST',
        headers: { origin: 'https://unrelated.invalid', 'X-Desk': '1' },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(base + '/data')).status, 403);
});

test('空楼层可移除，非空楼层拒绝删除，菜品修订只允许撤回一次', async (t) => {
  const { run, store } = await setup(t);
  const base = { op: 'submit', campusId, venueId, floor: '二楼' };
  await run({ ...base, kind: 'floor' });
  const del = { op: 'removeFloor', campusId, id: venueId, floor: '二楼', confirmName: '北苑餐厅' };
  await run(del);
  assert.deepEqual((await store.get('venues', venueId)).floors, ['一楼']);
  await run({ ...base, kind: 'floor' });
  await run({ ...base, kind: 'window', windowName });
  await assert.rejects(run(del), /窗口/);
  const windowId = hash([venueId, '二楼', windowName].join('\n'));
  const result = await run({ ...base, windowId, kind: 'menu', rows: [{ name: '豆浆', price: '2' }] });
  const [rev] = await store.list('revisions', { submissionId: result.id }, { limit: 1 });
  const undo = { op: 'undoDish', id: rev.id, campusId, confirmName: '豆浆' };
  await run(undo);
  assert.equal((await store.get('dishes', rev.dishId)).archived, true);
  await assert.rejects(run(undo), /撤回/);
});

test('校区管理员多校区登录、跨校区隔离、作用域变更和实时撤销', async (t) => {
  const { store, run } = await setup(t);
  const id = hash('student'),
    a = await store.get('accounts', id);
  const { privateKey } = generateKeyPairSync('ed25519'),
    { publicOf } = require('../apps/admin/auth.cjs');
  const { dispatch, gateway, isCampusAdmin } = require('../cloudfunctions/campus/desktop');
  const { env } = require('../cloudfunctions/campus/identity');
  const options = { store, roots: new Set([hash('root')]), cfg: {} };
  const cmd = {
    op: 'role',
    id,
    confirmed: true,
    enabled: true,
    confirmName: a.name,
    previous: [],
    campusIds: ['jinming', 'u4141012949'],
    permissions: ['review'],
    loginKey: publicOf(privateKey),
  };
  const post = (payload) => sign({ delegate: id, key: privateKey }, env, payload);
  await assert.rejects(run({ ...cmd, campusIds: ['nowhere'] }), /校区/);
  await run(cmd);
  const actor = await store.get('accounts', id);
  for (const s of cmd.campusIds)
    assert.equal(isCampusAdmin(actor, { scopeCampus: s, action: 'review' }), true);
  assert.equal(
    isCampusAdmin(actor, { scopeCampus: 'jinming', campusId: 'minglun', action: 'review' }),
    false,
  );
  assert.equal(isCampusAdmin(actor, { scopeCampus: 'jinming', action: 'adminCatalog' }), false);
  for (const campusId of [...cmd.campusIds, 'minglun'])
    await store.put('windows', campusId, { id: campusId, campusId });
  const snapshot = await dispatch(post({ op: 'snapshot' }), options);
  assert.equal(snapshot.result.accounts.length, 0);
  assert.deepEqual(snapshot.result.windows.map((w) => w.id).sort(), cmd.campusIds);
  await assert.rejects(dispatch(post({ op: 'role', campusId: 'jinming' }), options), /权限/);
  await assert.rejects(dispatch(post({ op: 'review', campusId: 'minglun' }), options), /权限/);
  await assert.rejects(dispatch(post({ op: 'submit', campusId: 'jinming' }), options), /权限/);
  const event = { httpMethod: 'POST', body: JSON.stringify(post({ op: 'ping' })) };
  assert.equal((await gateway(event, options)).statusCode, 200);
  assert.equal((await gateway({ ...event, body: '{}' }, options)).statusCode, 403);
  await run({ ...cmd, previous: cmd.campusIds, campusIds: ['minglun'], grantVersion: 1 });
  await assert.rejects(run({ ...cmd, previous: cmd.campusIds, grantVersion: 1 }), /变化/);
  await run({ ...cmd, enabled: false, previous: ['minglun'], grantVersion: 2 });
  assert.equal((await gateway(event, options)).statusCode, 403);
  assert.equal(
    require('../cloudfunctions/campus/registry')
      .catalog()
      .find((p) => p.id === 'u4141012949').school,
    '郑州师范学院',
  );
});

test('HTTP 网关入口在热容器残留微信上下文时仍走验签网关，且阻止小程序直调 desktop', async (t) => {
  const Module = require('node:module');
  const indexPath = require.resolve('../cloudfunctions/campus/index.js');
  const origLoad = Module._load;
  delete require.cache[indexPath];
  Module._load = function (request, parent, isMain) {
    if (request === 'wx-server-sdk') {
      return {
        init() {},
        database() {
          return { command: {}, collection: () => ({}) };
        },
        getWXContext: () => ({
          OPENID: 'stale-openid',
          APPID: 'wx0000000000000000',
          SOURCE: 'wx_client',
        }),
      };
    }
    return origLoad.apply(this, arguments);
  };
  t.after(() => {
    Module._load = origLoad;
    delete require.cache[indexPath];
  });
  const { main } = require(indexPath);
  const getRes = await main({ httpMethod: 'GET' }, {});
  assert.equal(getRes.statusCode, 403);
  assert.equal(getRes.headers['cache-control'], 'no-store');
  assert.equal(JSON.parse(getRes.body).error, '管理授权无效');

  const postRes = await main(
    { httpMethod: 'POST', body: JSON.stringify({ action: 'desktop', body: 'x', signature: 'y' }) },
    {},
  );
  assert.equal(postRes.statusCode, 403);
  assert.equal(JSON.parse(postRes.body).error, '管理授权无效');

  const wxRes = await main({ action: 'desktop' }, {});
  assert.equal(wxRes.statusCode, undefined);
  assert.equal(wxRes.error, '管理授权无效');
});

test('setWindowPhoto 替换窗口海报并清理旧云图，退回投稿时支持清理无效原图', async (t) => {
  const { store } = await setup(t);
  const removed = [];
  const jpegB64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]).toString('base64');
  const media = {
    path: (h) => (h.startsWith('hxfmedia:') ? h.slice(9) : ''),
    decode: (v) => ({ content: Buffer.from(v, 'base64'), extension: 'jpg' }),
    upload: async (k) => 'cloud://bucket/' + k + '.jpg',
    check: async () => {},
    remove: async (h) => removed.push(h),
    urls: async (hs) => Object.fromEntries(hs.map((h) => [h, 'https://example.com/' + h])),
  };
  const u = handler({ store, media, openId: 'student', isAdmin: () => false, moderation: async () => {} });
  await u({ action: 'login' });
  const roots = new Set([hash('root')]);
  const exec = (cmd) =>
    execute({ cmd: { confirmed: true, ...cmd }, nonce: randomBytes(16).toString('hex') }, { roots, store, media, cfg: {} });

  const up1 = await u({ action: 'uploadImage', purpose: 'windowPhoto', image: jpegB64 });
  const winSub = await u({ action: 'submit', kind: 'window', campusId, venueId, floor, windowName, fileID: up1.fileID });
  await exec({ op: 'review', campusId, id: winSub.id, status: 'pending', revision: 1, verdict: 'approved', viewed: true });
  const wid = hash([venueId, floor, windowName].join('\n'));
  const res = await exec({ op: 'setWindowPhoto', campusId, windowId: wid, image: jpegB64 });
  assert.equal(res.ok, true);
  assert.equal((await store.get('windows', wid)).photoFile, res.photoFile);
  assert.ok(removed.includes(up1.fileID));
  assert.equal(await store.get('uploads', media.path(up1.fileID)), null);

  const chunks = [jpegB64.slice(0, 30), jpegB64.slice(30, 60), jpegB64.slice(60)];
  const uploadId = 'chunktest01';
  assert.equal((await exec({ op: 'setWindowPhoto', campusId, windowId: wid, uploadId, part: 0, parts: 3, image: chunks[0] })).received, true);
  assert.equal((await exec({ op: 'setWindowPhoto', campusId, windowId: wid, uploadId, part: 1, parts: 3, image: chunks[1] })).received, true);
  const chunkRes = await exec({ op: 'setWindowPhoto', campusId, windowId: wid, uploadId, part: 2, parts: 3, image: chunks[2] });
  assert.equal(chunkRes.ok, true);
  assert.equal((await store.get('windows', wid)).photoFile, chunkRes.photoFile);
  assert.ok(removed.includes(res.photoFile));
  assert.equal(await store.get('uploads', hash('posterPart\n' + uploadId + '\n' + wid + '\n0')), null);

  const up2 = await u({ action: 'uploadImage', purpose: 'menu', image: jpegB64 });
  const badSub = await u({
    action: 'submit',
    kind: 'menu',
    campusId,
    venueId,
    floor,
    windowName,
    rows: [{ name: '测试菜', price: '5' }],
    fileID: up2.fileID,
  });
  await exec({
    op: 'review',
    campusId,
    id: badSub.id,
    status: 'pending',
    revision: 1,
    verdict: 'rejected',
    note: '非窗口图',
    cleanupPhoto: true,
  });
  assert.ok(removed.includes(up2.fileID));
  assert.equal(await store.get('uploads', media.path(up2.fileID)), null);

  await u({
    action: 'submit',
    kind: 'menu',
    campusId,
    venueId,
    floor,
    windowName,
    rows: [{ name: '炸淀粉肠', price: '2' }],
  });
  const menuSubs = await store.list('submissions', { campusId, kind: 'menu', status: 'pending' }, { limit: 5 });
  await exec({ op: 'review', campusId, id: menuSubs[0].id, status: 'pending', revision: 1, verdict: 'approved' });
  const dishId = hash(wid + '\n炸淀粉肠');
  const d1 = await exec({ op: 'setDishPhoto', campusId, dishId, image: jpegB64 });
  assert.equal(d1.ok, true);
  assert.equal((await store.get('dishes', dishId)).photoFile, d1.photoFile);
  const d2 = await exec({ op: 'setDishPhoto', campusId, dishId, image: jpegB64 });
  assert.equal(d2.ok, true);
  assert.ok(removed.includes(d1.photoFile));
});
