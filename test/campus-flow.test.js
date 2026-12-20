const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../preview/database.cjs');
const { handler, hash } = require('../cloudfunctions/campus/domain');

const scope = {
  campusId: 'jinming',
  venueId: 'beiyuan',
  windowName: '早餐铺',
  floor: '一楼',
};
async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hxftest-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  const store = openStore(path.join(dir, 'store'));
  const make = (openId) =>
    handler({
      store,
      openId,
      media: {
        urls: async (items) => Object.fromEntries(items.map((i) => [i, 'signed:' + i])),
      },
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
test('legacy requests default to anonymous and new bylines preserve earlier reviews', async (t) => {
  const { admin, user, store } = await setup(t);
  const target = { kind: 'venue', id: 'beiyuan' },
    read = () => admin({ ...target, action: 'ratingDetail' });
  const rate = (extra) =>
    user({
      ...target,
      action: 'rate',
      score: 8,
      comment: '留一条建议',
      ...extra,
    });
  await user({ action: 'updateProfile', name: '云朵' });
  await rate({ author: '管理员', authorName: '匿名伪造' });
  let r = await read();
  const id = r.reviews[0].id;
  assert.equal(r.reviews[0].author, undefined);
  await rate({ anonymous: false, author: '管理员', confirmName: '云朵' });
  r = await read();
  assert.equal(r.reviews[0].author, '云朵');
  assert.equal(r.count, 1);
  assert.equal(r.myAuthor, '');
  assert.equal((await user({ ...target, action: 'ratingDetail' })).myAnonymous, false);
  assert.deepEqual(Object.keys(r.reviews[0]).sort(), ['author', 'comment', 'date', 'id', 'score']);
  await user({ action: 'updateProfile', name: '小雨' });
  await assert.rejects(rate({ anonymous: false, confirmName: '云朵' }), /昵称/);
  assert.equal((await read()).reviews[0].author, '云朵');
  await rate({ anonymous: true, score: 7 });
  r = await read();
  assert.equal(r.count, 1);
  assert.notEqual(r.reviews[0].id, id);
  assert.equal(r.reviews.length,3);
  assert.equal(r.reviews[0].author,undefined);
  assert.equal(r.reviews[1].author,'云朵');
  assert.equal(r.reviews[2].id,id);
  assert.equal((await store.get('ratings', id)).authorName, undefined);
  await rate({ anonymous: 'false' });
  assert.equal((await read()).reviews[0].author, undefined);
  await assert.rejects(rate({ anonymous: false, comment: '违规' }));
  await rate({ anonymous: false, comment: '' });
  assert.equal((await read()).reviews.length, 4);
});
test('hidden text stays hidden if only byline changes and legacy ratings never expose an author', async (t) => {
  const { admin, user, store } = await setup(t);
  const target = { id: 'beiyuan', kind: 'venue' },
    event = { ...target, action: 'rate', score: 9, comment: '原文字' };
  await user(event);
  const read = () => admin({ ...target, action: 'ratingDetail' });
  const old = await store.get('ratings', (await read()).reviews[0].id);
  delete old.anonymous;
  await store.put('ratings', old.id, { ...old, authorName: '不该显示' });
  assert.equal((await read()).reviews[0].author, undefined);
  await store.put('ratings', old.id, { ...old, hidden: true });
  await user({ ...event, anonymous: false });
  assert.deepEqual((await read()).reviews, []);
});
async function windowSetup(t) {
  const s = await setup(t);
  const { id } = await s.admin({
    ...scope,
    action: 'adminCatalog',
    op: 'addWindow',
  });
  const old = await s.store.get('windows', id);
  await s.store.put('windows', id, {
    ...old,
    rating: { count: 10, sum: 88 },
    photoFile: 'old-photo',
  });
  await s.store.put('merchantClaims', id, { id, owner: 'someone' });
  const change = {
    action: 'submit',
    kind: 'windowChange',
    campusId: 'jinming',
    from: id,
    op: 'replace',
    toName: '小炒',
  };
  return { ...s, id, change };
}
test('replacement is reviewed, keeps old history and starts a separate unclaimed storefront', async (t) => {
  const { admin, user, approve, store, id, change } = await windowSetup(t);
  const event = await user(change);
  assert.equal((await user({ action: 'windowInfo', id })).window.name, '早餐铺');
  await assert.rejects(user({ action: 'review', id: event.id, verdict: 'approved' }));
  await admin({
    action: 'review',
    id: event.id,
    verdict: 'approved',
    edits: { windowName: '覆盖原窗口' },
  });
  const old = await store.get('windows', id);
  assert.equal(old.archived, true);
  assert.equal(old.rating.count, 10);
  assert.equal((await store.get('merchantClaims', id)).owner, 'someone');
  assert.equal((await user({ action: 'windowInfo', id })).window, null);
  const fresh = await store.get('windows', old.nextWindow);
  assert.equal(fresh.windowName, '小炒');
  assert.equal(fresh.previousWindow, id);
  assert(!fresh.photoFile && !fresh.rating && !fresh.activity);
  assert(!(await store.get('merchantClaims', fresh.id)));
  assert.equal(
    (await admin({ action: 'adminHistory', campusId: 'jinming' })).items.find((r) => r.ref === event.id)
      .action,
    'windowChange',
  );
  await assert.rejects(approve(event.id));
  await assert.rejects(admin({ ...scope, action: 'adminCatalog', op: 'addWindow' }), /变迁/);
});
test('moves and closures validate campus, approval race, untrusted text and floor', async (t) => {
  const { user, store, id, change, approve } = await windowSetup(t);
  for (const invalid of [
    { op: 'x' },
    { op: 'move', toVenue: 'wrong', toFloor: '一楼' },
    { campusId: 'minglun' },
    { op: 'move', toVenue: 'jiaoyuan', toFloor: '五楼' },
    { toName: '违规' },
    { toName: '' },
    { toName: '早餐铺' },
  ])
    await assert.rejects(user({ ...change, ...invalid }));
  const move = await user({
    ...change,
    op: 'move',
    toVenue: 'jiaoyuan',
    toFloor: '一楼',
    toName: '早餐铺',
  });
  const close = await user({ ...change, op: 'close' });
  await approve(move.id);
  await assert.rejects(approve(close.id));
  const next = await store.get('windows', (await store.get('windows', id)).nextWindow);
  assert.equal(next.venueId, 'jiaoyuan');
  const last = await user({ ...change, op: 'close', from: next.id });
  await approve(last.id);
  assert.equal((await store.get('windows', next.id)).archived, true);
  assert.equal(await store.count('windows', {}), 2);
});
test('a changed target cannot overwrite another window or shift a pinned menu', async (t) => {
  const { user, admin, approve, store, id, change } = await windowSetup(t);
  const submission = await user(change);
  await admin({
    ...scope,
    windowName: change.toName,
    action: 'adminCatalog',
    op: 'addWindow',
  });
  await assert.rejects(approve(submission.id), /目标窗口/);
  assert(!(await store.get('windows', id)).archived);
  await assert.rejects(
    user({
      ...scope,
      action: 'submit',
      kind: 'menu',
      expectedWindow: 'wrong',
      rows: [{ name: '豆浆', price: '2' }],
    }),
    /重选/,
  );
});
test('the header morph animates the actual destination; return geometry is measured anew', () => {
  const flow = require('../apps/miniprogram/services/flow');
  const box = { top: 481, left: 16, width: 102, height: 68, bottom: 549 };
  const pg = () => ({
    data: {},
    setData(v) {
      Object.assign(this.data, v);
    },
    createSelectorQuery() {
      return {
        select() {
          return this;
        },
        boundingClientRect(cb) {
          cb(box);
          return this;
        },
        exec() {},
      };
    },
  });
  const src = pg(),
    target = pg();
  flow.source(src, 'campus1', '/a.png', '.a', {
    id: 'campus1',
    campusId: 'jinming',
  });
  assert.equal(flow.preview('campus1', 'minglun'), null);
  assert.equal(flow.preview('campus1', 'jinming').id, 'campus1');
  Object.assign(box, { top: 15, width: 70, height: 47 });
  flow.enter(target, 'campus1', '.b');
  assert.match(target.data.arrival, /--fy:466\.00px/);
  assert.equal(target.data.moving, undefined);
  box.top = 380;
  flow.resume(src);
  assert.match(src.data.backTile.params, /--fy:-365.00px/);
  assert.equal(flow.preview('campus1', 'jinming'), null);
  flow.stop(src);
  flow.stop(target);
});
test('felt fallback art follows the venue and stall rather than the filter order', () => {
  const { venueArt, stallArt } = require('../apps/miniprogram/services/catalog');
  const stalls = [
    '黄焖鸡米饭',
    '老式烧饼',
    '麻辣香锅',
    '清粥铺',
    '手工水饺',
    '铁板饭',
    '小锅米线',
    '一碗烩面',
    '豫味小炒',
    '三号窗口',
  ];
  const keys = [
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
  assert.deepEqual(stalls.map(stallArt), keys);
  for (const index of [0, 1, 5]) {
    assert.equal(venueArt({ kind: '食堂', id: 'beiyuan' }, index), 'canteen');
    assert.equal(venueArt({ kind: '食堂', id: 'jiaoyuan' }, index), 'hall');
  }
  for (const key of [...keys, 'canteen', 'hall', 'fruit', 'snack', 'barber', 'store']) {
    const png = fs.readFileSync(path.resolve(__dirname, '../apps/miniprogram/assets/market-' + key + '.png'));
    assert.equal(png.readUInt32BE(0), 0x89504e47);
  }
});
test('vertical, short and cancelled drags do not change the selected tab', () => {
  const turns = [];
  const view = {
    ...require('../apps/miniprogram/services/glide'),
    data: {},
    setData(data) {
      Object.assign(this.data, data);
    },
    turnPage(n) {
      turns.push(n);
    },
  };
  const event = (x, y) => {
    const points = [{ clientX: x, clientY: y }];
    return { touches: points, changedTouches: points };
  };
  for (const [x, y, cancel] of [
    [10, 240],
    [48, 100],
    [15, 100, true],
    [220, 100],
    [15, 100],
  ]) {
    view.glideStart(event(100, 100));
    view.glideMove(event(x, y));
    if (cancel) view.glideCancel();
    view.glideEnd(event(x, y));
    assert(!view.data.glideStyle && !view.data.gliding);
  }
  assert.deepEqual(turns, [-1, 1]);
});
test('migration preflight preserves old anonymous data and flags partial changes', () => {
  const { plan } = require('../scripts/migration-v080.cjs');
  const data = {
    hxf_ratings: [{ comment: '旧评价' }],
    hxf_windows: [{ id: '1' }],
  };
  assert.deepEqual(plan(data).warnings, []);
  data.hxf_ratings.push({ anonymous: false, comment: '有署名' });
  data.hxf_windows.push({ changeType: 'close' });
  data.hxf_submissions = [{ kind: 'windowChange', status: 'pending' }];
  const snap = JSON.stringify(data);
  const result = plan(data);
  assert.equal(result.requiredWrites, 0);
  assert.equal(result.warnings.length, 3);
  assert.equal(JSON.stringify(data), snap);
});
async function ratingFixture(t) {
  const s = await setup(t);
  const targets = [];
  for (const suffix of ['own', 'other']) {
    const w = {
      id: 'w' + suffix,
      venueId: 'beiyuan',
      campusId: 'jinming',
      floor: '一楼',
      venueName: '北苑',
      venueKind: '食堂',
      windowName: suffix,
    };
    await s.store.put('windows', w.id, w);
    const d = { ...w, id: 'd' + suffix, windowId: w.id, name: '米饭' + suffix, price: 600 };
    await s.store.put('dishes', d.id, d);
    targets.push({ id: w.id, kind: 'window' }, { id: d.id, kind: 'dish' });
  }
  const certify = async () => {
    const uid = hash('student');
    await s.store.put('accounts', uid, {
      ...(await s.store.get('accounts', uid)),
      approvedMerchant: true,
      venueId: 'beiyuan',
      floor: '一楼',
      windowName: 'own',
    });
  };
  return { ...s, targets, certify };
}
test('certified accounts can review own and other targets with a server byline, without rewriting history',async t=>{
  const {targets,user,certify,store}=await ratingFixture(t);
  await user({...targets[0],action:'rate',score:7,comment:'之前',merchantLabel:'假冒'});
  await certify();
  const actor=handler({store,isAdmin:()=>true,openId:'student',moderation:async()=>{}});
  for(const target of [...targets,{kind:'venue',id:'beiyuan'}]){
    const before=await actor({...target,action:'ratingDetail'});
    assert.equal(before.canRate,true);
    assert.equal(before.merchantLabel,'商家 · 北苑餐厅 · 一楼 · own');
    await actor({...target,action:'publishReviewV2',score:9,comment:'现在',anonymous:true,merchantLabel:'假冒',studentView:true});
    const result=await user({...target,action:'ratingDetail'});
    assert.equal(result.reviews[0].merchantLabel,before.merchantLabel);
    assert.equal(result.reviews[0].author,undefined);
    assert.equal(result.reviews[0].score,9);
    if(target===targets[0]){
      assert.equal(result.reviews.length,2);
      assert.equal(result.reviews[1].merchantLabel,undefined);
      assert.deepEqual((await store.get('windows',target.id)).rating,{count:1,sum:9});
    }
  }
});
test('certification during moderation cannot race a rating transaction', async (t) => {
  const { targets, certify, store } = await ratingFixture(t);
  const race = handler({ store, isAdmin: () => false, openId: 'student', moderation: certify });
  await assert.rejects(race({ ...targets[3], action: 'rate', score: 9, comment: '测评' }), /工作人员/);
  assert.equal(await store.count('ratingStats', {}), 0);
});
test('replies are moderated, bound to the visible review and independent of scores', async (t) => {
  const { user, admin, store, targets, certify, make } = await ratingFixture(t);
  const target = targets[0];
  const rate = (comment, score = 8) => admin({ ...target, action: 'rate', score, comment });
  const read = () => user({ ...target, action: 'ratingDetail' });
  await rate('早上有吗');
  const r = (await read()).reviews[0];
  const msg = {
    ...target,
    action: 'replyReview',
    reviewId: r.id,
    expectedComment: r.comment,
    comment: '十点开始',
    staff: true,
    author: '假冒',
  };
  await assert.rejects(make('unregistered')(msg), /登录/);
  await assert.rejects(user({ ...msg, comment: '违规' }), /不通过/);
  await assert.rejects(user({ ...msg, comment: 'x'.repeat(161) }));
  await assert.rejects(user({ ...msg, ...targets[2] }), /变化/);
  await assert.rejects(user({ ...msg, expectedComment: '旧评论' }), /变化/);
  const { replies } = await user(msg);
  assert.equal(replies[0].author, '匿名同学');
  assert.deepEqual(Object.keys(replies[0]).sort(), ['author', 'comment', 'date', 'id']);
  await assert.rejects(user(msg), /回复过/);
  await assert.rejects(user({ ...msg, comment: '再发' }), /稍等/);
  await rate(r.comment, 9);
  assert.equal((await read()).reviews.find(row=>row.id===r.id).replies.length,1);
  assert.notEqual((await read()).reviews[0].id,r.id);
  assert.deepEqual((await store.get('windows', target.id)).rating, { count: 1, sum: 9 });
  await rate('改成另一条');
  assert(JSON.stringify(await read()).includes('十点开始'));
  const newest=(await read()).reviews[0];
  await assert.rejects(user({...msg,reviewId:newest.id}), /变化/);
  await certify();
  const result = await user({ ...msg, reviewId:newest.id, expectedComment: '改成另一条' });
  assert.equal(result.replies[0].author, '商家 · 北苑餐厅 · 一楼 · own');
  assert.equal((await read()).count, 1);
  const off = handler({ store, openId: 'student', isAdmin: () => false, ratingsEnabled: false });
  await assert.rejects(off(msg), /未开放/);
});
test('reporting a reply hides just the intended reply, not its parent or votes', async (t) => {
  const { admin, user, targets, store, approve } = await ratingFixture(t);
  const target = targets[1];
  await admin({ ...target, action: 'rate', score: 9, comment: '问问大家' });
  const read = () => admin({ ...target, action: 'ratingDetail' });
  const [{ id, comment }] = (await read()).reviews;
  const msg = {
    ...target,
    action: 'replyReview',
    reviewId: id,
    expectedComment: comment,
    comment: '测试回复',
  };
  const { replies } = await user(msg);
  const report = { action: 'reportReview', id, replyId: replies[0].id, reason: '其他不当内容' };
  await assert.rejects(admin({ ...report, replyId: 'wrong' }));
  await admin(report);
  await admin(report);
  const queue = await store.list('submissions', { kind: 'report' }, { limit: 5 });
  assert.equal(queue.length, 1);
  await approve(queue[0].id);
  const result = await read();
  assert.equal(result.count, 1);
  assert.equal(result.reviews[0].comment, comment);
  assert.deepEqual(result.reviews[0].replies, []);
  await admin({ action: 'reportReview', id });
  const [pending] = await store.list('submissions', { status: 'pending' }, { limit: 5 });
  await approve(pending.id);
  await assert.rejects(user(msg), /变化/);
  assert.deepEqual((await read()).reviews, []);
});
test('charts compute their own half, minimum voters, raw score cutoff, price and order', async (t) => {
  const { store, user } = await ratingFixture(t);
  for (const [i, [sum, count, price]] of [
    [50, 5, 800],
    [81, 10, 1200],
    [740, 100, 1000],
    [36, 5, 600],
    [699, 100, 300],
    [40, 4, 400],
    [84, 10, null],
    [42, 5, 700],
  ].entries()) {
    const id = 'dish' + i,
      name = (i === 7 ? '牛肉面' : '米饭') + i;
    const dish = {
      id,
      windowId: 'wown',
      campusId: 'jinming',
      name,
      price,
      rating: { sum, count },
      archived: i === 6,
    };
    await store.put('dishes', id, dish);
    await store.put('ratingStats', id, {
      id,
      targetId: id,
      kind: 'dish',
      campusId: 'jinming',
      sum,
      count,
      name,
    });
  }
  const r = await user({ action: 'foodRanking', campusId: 'jinming', kind: 'dish', charts: true });
  const chart = (k) => r.boards.find((x) => x.key === k)?.items;
  assert.equal(chart('best').length, 2);
  assert.equal(chart('best')[0].id, 'dish0');
  assert.equal(chart('popular')[0].id, 'dish2');
  assert.equal(chart('米饭').length, 2);
  assert.equal(chart('面食'), undefined);
  assert.equal(chart('budget').length, 2);
  for (const x of r.boards.flatMap((b) => b.items)) {
    assert(x.score >= 7 && x.count >= 5);
    assert(!['dish4', 'dish5', 'dish6'].includes(x.id));
    assert(!('sum' in x));
  }
  for (const action of ['dish', 'ratingDetail']) {
    const d = await user({ action, kind: 'dish', id: 'dish4' });
    assert.equal((d.dish || d).score, null);
  }
});

test('multiple comments keep their original IDs and replies, one vote per person',async t=>{
 const {user}=await setup(t);
 const target={kind:'venue',id:'beiyuan'};
 const rate=(comment,score)=>user({...target,action:'rate',comment,score,multiple:true,anonymous:false});
 await rate('第一餐',8);
 const first=(await user({...target,action:'ratingDetail'})).reviews[0];
 await rate('第二餐',6);await rate('第三餐',9);
 const result=await user({...target,action:'ratingDetail'});
 assert.equal(result.count,1);assert.equal(result.myScore,9);assert.equal(result.reviews.length,3);
 assert.deepEqual(result.reviews.find(r=>r.id===first.id),first);
});
test('official university directory matches local selection and server allowlist', async t=>{
 const all=require('../cloudfunctions/campus/universities');
 assert.deepEqual(all,require('../apps/miniprogram/pages/schools/universities'));
 assert.equal(new Set(all.map(x=>x[0])).size,3196);
 const {user}=await setup(t);
 assert.deepEqual((await user({action:'venues',campusId:'u'+all[0][0]})),[]);
 await assert.rejects(user({action:'venues',campusId:'u0000000000'}),/校区/);
});
test('independent signed and anonymous reviews use the trusted profile and preserve one vote per person', async t=>{
  const {user,admin,targets,store}=await ratingFixture(t);
  const uid=hash('student');
  await store.put('accounts',uid,{...await store.get('accounts',uid),name:'云朵',avatarFile:'avatar-doc',publicAvatar:'avatar-doc'});
  for(const target of targets.slice(0,2)){
    const write={action:'rate',...target,shareProfile:true,author:'伪造',avatar:'伪造'};
    await user({...write,score:9,anonymous:false,comment:'首条'});
    await user({...write,score:7,anonymous:true,comment:'再来一次'});
    const {reviews,count}=await admin({action:'ratingDetail',...target});
    assert.equal(count,1);
    assert.deepEqual(reviews.map(r=>r.score),[7,9]);
    assert.equal(reviews[1].author,'云朵');
    assert.equal(reviews[1].avatar,'signed:avatar-doc');
    assert.equal(reviews[0].author,undefined);
    assert.equal(reviews[0].avatar,undefined);
    assert.equal(reviews[0].comment,'再来一次');
    assert.notEqual(reviews[0].id,reviews[1].id);
  }
});

test('a failed portrait check never publishes a private image, and a passed check is cached',async t=>{
  const {admin,store,targets}=await ratingFixture(t),uid=hash('student');
  await store.put('accounts',uid,{...await store.get('accounts',uid),name:'小苗',avatarFile:'private'});
  let checks=0;
  const call=handler({store,openId:'student',isAdmin:()=>false,moderation:async()=>{},media:{safePortrait:async()=>++checks>1}});
  const target=targets[0];
  for(let i=0;i<3;i++)await call({action:'rate',...target,score:9,anonymous:false,shareProfile:true,comment:'评价'+i});
  const {reviews}=await admin({action:'ratingDetail',...target});
  assert.equal(checks,2);
  assert.deepEqual(reviews.map(x=>x.avatar),['signed:private','signed:private',undefined]);
  assert.equal(reviews[2].author,'小苗');
  assert.deepEqual((await call({action:'myActivity'})).items.map(x=>x.comment),['评价2','评价1','评价0']);
});
test('review pagination uses a stable id for tied timestamps',async t=>{
  const {store,user}=await setup(t),aggregateId=hash('venue\nbeiyuan');
  for(let n=0;n<51;n++){
    const id=String(100+n);
    await store.put('ratings',id,{id,aggregateId,updatedAt:1700000000000,comment:'评价'+n,score:8});
  }
  const read=after=>user({action:'ratingDetail',kind:'venue',id:'beiyuan',after});
  const first=await read(),second=await read(first.nextReview);
  assert.equal(first.reviews.length,50);
  assert.deepEqual(second.reviews.map(x=>x.id),['100']);
  assert.equal(new Set([...first.reviews,...second.reviews].map(x=>x.id)).size,51);
});
