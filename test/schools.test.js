const { test } = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('fs'),
  path = require('path'),
  os = require('os');
const { openStore } = require('../preview/database.cjs');
const { handler } = require('../cloudfunctions/campus/domain');
const draft = {
  action: 'submitCampus',
  school: '青松大学',
  name: '主校区',
  city: '开封',
  source: '学校官网招生简章',
};
async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fxt-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = openStore(path.join(dir, 'db'));
  const create = (openId) =>
    handler({
      openId,
      store,
      isAdmin: (x) => x === 'root',
      media: { urls: () => ({}) },
      moderation: async (x) => {
        if (x.includes('违规')) throw Error('违规');
      },
    });
  const user = create('u'),
    admin = create('root');
  for (const call of [user, admin]) await call({ action: 'login' });
  const approve = async (req) => admin({ action: 'reviewCampus', ...req, verdict: 'approved' });
  return { admin, user, approve, store, create };
}
test('campus publication requires moderation, current version and admin; search never returns review fields', async (t) => {
  const { user, admin, approve, create } = await setup(t);
  await assert.rejects(create('other')(draft), /登录/);
  await assert.rejects(user({ ...draft, source: '违规的学校' }), /违规/);
  await assert.rejects(user({ ...draft, school: '河 南大学', name: '明伦' }), /已收录/);
  const req = await user(draft);
  await assert.rejects(user({ ...draft, name: ' 主 ' }), /审核/);
  await assert.rejects(user({ action: 'campusRequests', queue: true }), /管理员/);
  await assert.rejects(user({ action: 'reviewCampus', ...req, verdict: 'approved' }), /管理员/);
  await assert.rejects(user({ action: 'venues', campusId: req.id }), /校区/);
  assert.equal((await user({ action: 'campusSearch', query: '青松' })).items.length, 0);
  await admin({ action: 'reviewCampus', ...req, verdict: 'rejected', note: '补充来源' });
  const retry = await user(draft);
  await assert.rejects(approve(req), /变更/);
  await approve(retry);
  await assert.rejects(approve(retry), /变更/);
  const list = await user({ action: 'campusSearch', query: '青松' });
  assert.equal(list.items.length, 1);
  assert.deepEqual(Object.keys(list.items[0]).sort(), ['city', 'id', 'name', 'school', 'schoolId']);
  assert.equal((await user({ action: 'campusRequests' })).items[0].status, 'approved');
});
test('schools with identical campus/venue names have isolated venues, votes, queue, history and staff actions', async (t) => {
  const { user, admin, approve } = await setup(t);
  const a = await user(draft),
    b = await user({ ...draft, school: '白鹭大学' });
  await approve(a);
  await approve(b);
  assert.notEqual(a.id, b.id);
  const scoped = (fn, c) => (p) => fn({ ...p, scopeCampus: c.id });
  const u = scoped(user, a),
    v = scoped(user, b),
    root = scoped(admin, a),
    other = scoped(admin, b);
  const event = {
    action: 'submit',
    kind: 'venue',
    venueKind: '食堂',
    floor: '一楼',
    venueName: '学生食堂',
  };
  const sub = await u({ ...event, campusId: a.id });
  assert.equal((await other({ action: 'queue' })).items.length, 0);
  await assert.rejects(other({ action: 'review', id: sub.id, verdict: 'approved' }), /校区/);
  await root({ action: 'review', id: sub.id, verdict: 'approved' });
  const venue = (await u({ action: 'venues', campusId: a.id }))[0];
  assert.equal((await v({ action: 'venues', campusId: b.id })).length, 0);
  const sub2 = await v({ ...event, campusId: b.id });
  await other({ action: 'review', id: sub2.id, verdict: 'approved' });
  assert.notEqual((await v({ action: 'venues', campusId: b.id }))[0].id, venue.id);
  await assert.rejects(v({ action: 'venues', campusId: a.id }), /校区/);
  await assert.rejects(v({ action: 'venueInfo', id: 'beiyuan' }));
  await assert.rejects(v({ action: 'ratingDetail', kind: 'venue', id: venue.id }), /校区/);
  await assert.rejects(v({ action: 'rate', kind: 'venue', score: 9, id: venue.id }), /校区/);
  await u({ action: 'rate', kind: 'venue', score: 8, id: venue.id });
  assert.equal((await u({ action: 'myActivity' })).count, 1);
  assert.equal((await v({ action: 'myActivity' })).count, 0);
  assert.equal((await v({ action: 'history' })).items.length, 1);
  const add = {
    action: 'adminCatalog',
    op: 'addWindow',
    campusId: a.id,
    venueId: venue.id,
    floor: '一楼',
    windowName: '一号',
  };
  await root(add);
  const w = (await u({ action: 'windowCatalog', campusId: a.id, venueId: venue.id })).items[0];
  await assert.rejects(v({ action: 'windowInfo', id: w.id }), /校区/);
  await assert.rejects(other({ action: 'adminCatalog', op: 'archiveWindow', id: w.id }), /校区/);
  await root({ ...add, op: 'addDish', name: '炒饭', price: '8' });
  const d = (await u({ action: 'dishes', campusId: a.id })).items[0];
  await assert.rejects(v({ action: 'dish', id: d.id }), /校区/);
  await assert.rejects(v({ action: 'rate', kind: 'dish', score: 10, id: d.id }), /校区/);
  assert.equal((await v({ action: 'dishes', campusId: b.id })).items.length, 0);
});


test('directory pagination keeps seeds once, excludes pending records, and protects quotas',async t=>{
 const {store,user}=await setup(t);
 for(let i=0;i<23;i++){
   const id='c'+i.toString(16).padStart(28,'0');
   await store.put('plans',id,{id,type:'campus-v1',status:i===22?'pending':'approved',name:'主校区',school:'校'+i,schoolId:'s'+i,search:'校'+i,city:'开封'});
 }
 const first=await user({action:'campusSearch'}),second=await user({action:'campusSearch',after:first.next});
 assert.equal(first.items.length,23);assert.equal(second.items.length,2);
 assert.equal(new Set([...first.items,...second.items].map(r=>r.id)).size,25);
 for(let i=0;i<5;i++)await user({...draft,name:'新校区'+i});
 await assert.rejects(user(draft),/5 次/);
});

