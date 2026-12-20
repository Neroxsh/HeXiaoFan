const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../preview/database.cjs');
const { handler, hash } = require('../cloudfunctions/campus/domain');
const { top } = require('../cloudfunctions/campus/ratings');
const scope = { campusId: 'jinming', venueId: 'beiyuan', windowName: '早餐铺', floor: '一楼' };
async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hxftest-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  const store = openStore(path.join(dir, 'store'));
  const make = (openId) =>
    handler({
      store,
      openId,
      media: { urls: async (items) => Object.fromEntries(items.map((i) => [i, 'signed:' + i])) },
      isAdmin: (n) => n === 'root',
      moderation: async (s) => {
        if (s.includes('违规')) throw Error('不通过');
      },
    });
  const admin = make('root'),
    user = make('student');
  for (const call of [admin, user]) await call({ action: 'login' });
  const approve = (id) => admin({ action: 'review', verdict: 'approved', id });
  return { admin, user, make, store, approve };
}
test('home settings allow only in-campus editorial content, with role guards, history, moderation and conflict check', async (t) => {
  const { admin, user } = await setup(t);
  const value = { notice: '食堂调整', pin: 'beiyuan', keywords: ['早餐', '鸡蛋'], until: '', ai: true };
  const payload = { action: 'saveSettings', campusId: 'jinming', version: 0, value };
  await assert.rejects(user(payload), /管理员/);
  await assert.rejects(user({ action: 'adminSettings', campusId: 'jinming' }), /管理员/);
  await assert.rejects(admin({ ...payload, campusId: 'minglun' }), /校区/);
  await assert.rejects(admin({ ...payload, value: { ...value, notice: '违规' } }), /不通过/);
  await assert.rejects(admin({ ...payload, value: { ...value, until: '2020-01-01' } }), /日期/);
  const results = await Promise.allSettled([admin(payload), admin(payload)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const view = await user({ action: 'homeSettings', campusId: 'jinming' });
  assert.equal(view.notice, value.notice);
  assert.equal(view.ai, undefined);
  assert.equal(view.actorId, undefined);
  assert.equal((await admin({ action: 'adminSettings', campusId: 'jinming' })).history.length, 1);
  assert.equal((await user({ action: 'homeSettings', campusId: 'minglun' })).notice, '');
});
test('window without menu can be found, archived and low-score details do not leak', async (t) => {
  const { admin, user, store } = await setup(t);
  const { id } = await admin({ ...scope, action: 'adminCatalog', op: 'addWindow' });
  const w = await store.get('windows', id);
  await store.put('windows', id, { ...w, rating: { sum: 69, count: 10 } });
  const q = { action: 'searchWindows', campusId: 'jinming', query: '早 餐' };
  const { items } = await user(q);
  assert.equal(items[0].score, null);
  assert.equal(items[0].rating, undefined);
  assert.equal((await user({ ...q, campusId: 'minglun' })).items.length, 0);
  await admin({ action: 'adminCatalog', op: 'archiveWindow', id });
  assert.equal((await user(q)).items.length, 0);
});
test('seed venue rating and corrections survive menu approvals without changing keys', async (t) => {
  const { user, admin, make, approve, store } = await setup(t);
  const target = { id: 'beiyuan', kind: 'venue' };
  for (let i = 0; i < 5; i++) {
    const who = make('u' + i);
    await who({ action: 'login' });
    await who({ ...target, action: 'rate', score: 8 });
  }
  const menu = { ...scope, action: 'submit', kind: 'menu', rows: [{ name: '煎蛋', price: '2' }] };
  await approve((await user(menu)).id);
  const wid = hash([scope.venueId, scope.floor, scope.windowName].join('\n'));
  for (const [field, label] of [
    ['venue', '北苑食堂'],
    ['floor', '一层'],
    ['window', '阳光早餐'],
  ]) {
    const { id } = await user({ ...scope, action: 'submit', kind: 'correction', field, label });
    await approve(id);
  }
  await approve((await user({ ...menu, rows: [{ name: '小米粥', price: '1' }] })).id);
  const venue = (await user({ action: 'venues', campusId: 'jinming' })).find((v) => v.id === 'beiyuan');
  assert.equal(venue.displayName, '北苑食堂');
  assert.equal(venue.floorLabels['一楼'], '一层');
  assert.equal(venue.score, 8);
  assert.equal((await store.get('windows', wid)).windowName, '早餐铺');
  const info = await user({ action: 'windowInfo', id: wid });
  assert.equal(info.window.name, '阳光早餐');
  assert.equal(info.window.location, '北苑食堂 · 一层');
  assert.equal((await user({ ...scope, action: 'dishes', window: scope.windowName })).items.length, 2);
  await assert.rejects(user({ ...scope, action: 'adminHistory' }), /管理员/);
  assert.equal(
    (await admin({ ...scope, action: 'adminHistory' })).items.filter((r) => r.action === 'correction')
      .length,
    3
  );
});
test('reported reviews remain visible until action, hiding keeps score, a stale report cannot hide new text', async (t) => {
  const { admin, user, make, approve } = await setup(t);
  const reporter = make('other');
  await reporter({ action: 'login' });
  const target = { kind: 'venue', id: 'beiyuan' };
  const rate = (comment) => user({ ...target, action: 'rate', score: 9, comment });
  const detail = () => user({ ...target, action: 'ratingDetail' });
  await rate('还不错');
  const report = { action: 'reportReview', id: (await detail()).reviews[0].id, reason: '其他不当内容' };
  await reporter(report);
  await reporter(report);
  const queue = await admin({ action: 'queue' });
  assert.equal(queue.items.length, 1);
  assert.equal(queue.items[0].reportedComment, '还不错');
  assert.equal((await detail()).reviews.length, 1);
  await approve(queue.items[0].id);
  assert.equal((await detail()).reviews.length, 0);
  assert.equal((await detail()).count, 1);
  await rate('很好');
  await reporter({...report,id:(await detail()).reviews[0].id});
  const old = (await admin({ action: 'queue' })).items[0];
  await new Promise((resolve) => setTimeout(resolve, 10));
  await rate('新内容');
  await approve(old.id);
  assert.equal((await detail()).reviews.length,1);
  assert.equal((await detail()).reviews[0].comment, '新内容');
});
test('meal tickets only return active local food within budget, avoiding recent picks', async (t) => {
  const { admin, user, approve } = await setup(t);
  const menu = {
    ...scope,
    action: 'submit',
    kind: 'menu',
    rows: [
      { name: '煎蛋', price: '2' },
      { name: '豆浆', price: '3' },
      { name: '大餐', price: '14' },
      { name: '未知', price: '' },
    ],
  };
  await approve((await user(menu)).id);
  const q = { action: 'random', campusId: 'jinming', maxPrice: 800 };
  const first = (await user(q)).dish;
  assert.ok([200, 300].includes(first.price));
  const second = (await user({ ...q, exclude: [first.id] })).dish;
  assert.notEqual(second.id, first.id);
  assert.ok([200, 300].includes(second.price));
  await admin({ action: 'adminCatalog', op: 'archiveWindow', id: first.windowId });
  assert.equal((await user(q)).dish, null);
});
test('odd food rankings never show more than half', () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({
    id: String(i),
    targetId: String(i),
    name: String(i),
    count: 10,
    sum: 80 + i,
  }));
  assert.equal(top(rows, 'dish').length, 2);
  assert.equal(top(rows.slice(0, 1), 'window').length, 0);
});
test('food and life tabs persist; shop, window and dish taps only browse, photos only preview', async () => {
  const events = [],
    storage = {};
  global.wx = {
    getStorageSync: (k) => storage[k] || '',
    setStorageSync: (k, v) => {
      storage[k] = v;
    },
    navigateTo: ({ url }) => events.push(url),
    previewImage: (o) => events.push(o.urls[0]),
    chooseMedia: () => assert.fail('accidental upload'),
  };
  const load = (name) => {
    let page;
    global.Page = (opts) =>
      (page = {
        ...opts,
        setData(data) {
          Object.assign(this.data, data);
        },
      });
    const mod = require.resolve('../apps/miniprogram/pages/' + name + '/index');
    delete require.cache[mod];
    require(mod);
    return page;
  };
  const home = load('canteen');
  const tap = (id) => ({ currentTarget: { dataset: { id } } });
  home.switchSection({ currentTarget: { dataset: { section: 'life' } } });
  const next = load('canteen');
  next.onLoad();
  assert.equal(next.data.section, 'life');
  home.data.venues = [{ id: 'shop', windowId: 'barber' }];
  home.openVenue(tap('shop'));
  load('menu').openWindow(tap('win'));
  const window = load('dish');
  window.data.dish = { photo: 'local' };
  window.previewPhoto();
  window.openItem(tap('dish'));
  assert.deepEqual(events, [
    '/pages/dish/index?kind=window&id=barber',
    '/pages/dish/index?kind=window&id=win',
    'local',
    '/pages/dish/index?id=dish',
  ]);
});
test('menu cover preview is only available to authorized reviewers and owners', async (t) => {
  const { store, admin, user } = await setup(t);
  await store.put('submissions', 'm1', {
    id: 'm1',
    kind: 'menu',
    status: 'pending',
    owner: 'different',
    fileID: 'menu-image',
    coverFileID: 'crop-image',
  });
  const result = await admin({ action: 'queue' });
  assert.equal(result.items[0].coverPreview, 'signed:crop-image');
  assert.equal((await user({ action: 'history', id: 'm1' })).items.length, 0);
});

test('offline migration checks are read-only and flag conflicting reserved keys', () => {
  const { plan } = require('../scripts/migration-v080.cjs');
  const data = {
    hxf_venues: [{ id: 'old', floors: ['一楼'] }],
    hxf_revisions: [{ id: 'homejinming', action: 'homeCurrent' }],
  };
  const copy = structuredClone(data);
  assert.equal(plan(data).requiredWrites, 0);
  assert.equal(plan(data).warnings.length, 0);
  assert.deepEqual(data, copy);
  data.hxf_revisions[0].action = 'legacy';
  assert.equal(plan(data).warnings.length, 1);
});
test('the deployment entry point declares the safety permission and makes no inference calls', () => {
  const dir = path.resolve(__dirname, '../cloudfunctions/campus');
  const config = require(path.join(dir, 'config.json'));
  assert.ok(config.permissions.openapi.includes('security.msgSecCheck'));
  const source = fs.readFileSync(path.join(dir, 'index.js'), 'utf8');
  assert.doesNotMatch(source, /createNewInstance|\.ai\(|recognize|vision\.provider/);
  const lock = require(path.join(dir, 'package-lock.json'));
  assert.equal(lock.packages['node_modules/@cloudbase/node-sdk'].version, '4.2.2');
  assert.equal(lock.packages['node_modules/@cloudbase/js-sdk'].version, '3.11.3');
});

test('venue score-only votes and hidden comments cannot mask later reviews',async t=>{
 const {store,user}=await setup(t);
 const target={kind:'venue',id:'beiyuan'}, aggregateId=hash('venue\nbeiyuan');
 for(let i=0;i<152;i++){
   const id=String(i).padStart(4,'0');
   await store.put('ratings',id,{id,aggregateId,updatedAt:1700000000000-i,score:8,hidden:i===0,comment:i===0?'不可见':i===151?'二楼有座':'',owner:'private'});
 }
 await store.put('ratingStats',aggregateId,{id:aggregateId,count:152,sum:1216});
 const get=after=>user({action:'ratingDetail',...target,after});
 const first=await get();
 assert.equal(first.count,152);
 assert.deepEqual(first.reviews,[]);
 assert.ok(first.nextReview);
 const second=await get(first.nextReview);
 assert.equal(second.reviews.length,1);
 assert.equal(second.reviews[0].comment,'二楼有座');
 assert.equal(second.reviews[0].owner,undefined);
 assert.equal(second.nextReview,null);
});
test('venue list and detail retain existing votes on first edit with missing stats',async t=>{
 const {store,user}=await setup(t);
 const id='beiyuan',kind='venue',campusId='jinming';
 await store.put('venues',id,{id,campusId,approved:true,kind:'食堂',name:'北苑餐厅',floors:['一楼'],rating:{count:28,sum:241}});
 for(const [score,n] of [[null,28],[8,29],[9,29]]){
   if(score) await user({action:'rate',id,kind,score,comment:'午餐'});
   const list=(await user({action:'venues',campusId})).find(x=>x.id===id);
   const detail=await user({action:'ratingDetail',id,kind});
   assert.equal(detail.count,n);
   assert.equal(list.count,n);
   assert.equal(detail.score,list.score);
   assert.equal(detail.reviews.length,score===9?2:score?1:0);
 }
});
