const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { handler } = require('../cloudfunctions/campus/domain');
const { openStore } = require('../preview/database.cjs');

function controls(t) {
  const root = mkdtempSync(join(tmpdir(), 'hxf-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = openStore(join(root, 'data.json'));
  const media = { path: (value) => value.split('/').at(-1).split('.')[0], check: async () => {}, urls: async () => ({}) };
  const recognize = async () => [{ name: '番茄鸡蛋饭', price: '11.50' }];
  return (openId) => handler({ store, media, recognize, isAdmin: (value) => value === 'admin', openId });
}

test('corrected results stay private until approval and produce a ranked contribution', async (t) => {
  const call = controls(t), student = call('student'), other = call('other'), admin = call('admin');
  const campusId = 'jinming';
  const scope = { campusId, venueId: 'beiyuan', floor: '一楼', windowName: '三号窗口' };
  const request = (action, fields) => ({ action, ...fields });
  await Promise.all([student({ action: 'login' }), other({ action: 'login' }), admin({ action: 'login' })]);
  const { path } = await student({ action: 'ticket' });
  const fileID = 'cloud://test/' + path;
  const submission = request('submit', { kind: 'menu', fileID, ...scope, rows: [{ name: '番茄炒蛋盖饭', price: '12' }] });
  await assert.rejects(other(submission), /上传文件无效|无效|过期/);
  const { id } = await student(submission);
  assert.equal((await student(submission)).id, id);
  assert.equal((await student(request('dishes', scope))).items.length, 0);
  assert.equal((await other({ action: 'history' })).items.length, 0);
  await assert.rejects(student({ action: 'review', id, verdict: 'approved' }), /仅管理员/);
  await admin({ action: 'review', id, verdict: 'approved' });
  const { items, windows } = await student(request('dishes', scope));
  assert.deepEqual(windows, ['三号窗口']);
  assert.equal(items[0].name, '番茄炒蛋盖饭');
  assert.equal(items[0].price, 1200);
  assert.equal((await student({ action: 'history' })).items[0].status, 'approved');
  assert.equal((await student({ action: 'ranking', campusId }))[0].count, 1);
  await assert.rejects(admin({ action: 'review', id, verdict: 'approved' }), /已经处理/);
  const pic = await student({ action: 'ticket' });
  const photo = await student({ action: 'submit', kind: 'photo', dishId: items[0].id, fileID: 'cloud://test/' + pic.path });
  await admin({ action: 'review', id: photo.id, verdict: 'rejected', note: '请补拍清晰正面照' });
  assert.equal((await student({ action: 'history' })).items.find((item) => item.id === photo.id).note, '请补拍清晰正面照');
});

test('new venues can pass review and merchants are restricted to their approved floor and window', async (t) => {
  const call = controls(t), student = call('student'), admin = call('admin');
  await student({ action: 'login' });
  await admin({ action: 'login' });
  const campusId = 'jinming';
  const venue = await student({ action: 'submit', kind: 'venue', campusId, venueName: '测试小吃街', floor: '室外', venueKind: '小吃街' });
  await admin({ action: 'review', id: venue.id, verdict: 'approved' });
  const place = (await student({ action: 'venues', campusId })).find((item) => item.name === '测试小吃街');
  assert.equal(place.kind, '小吃街');
  const { path } = await student({ action: 'ticket' });
  const application = await student({ action: 'submit', kind: 'merchant', campusId, venueId: place.id, floor: '室外',
    windowName: '三号门店', contact: '测试联系人', fileID: 'cloud://test/' + path });
  assert.equal((await student({ action: 'account' })).account.role, 'student');
  await admin({ action: 'review', id: application.id, verdict: 'approved' });
  assert.equal((await student({ action: 'account' })).account.role, 'merchant');
  const file = await student({ action: 'ticket' });
  await assert.rejects(student({ action: 'submit', kind: 'menu', campusId, venueId: place.id, floor: '一楼',
    windowName: '三号门店', fileID: 'cloud://test/' + file.path, rows: [{ name: '测试菜', price: '12' }] }), /自己窗口/);
});

test('a numbered window admits four distinct workers, then refuses the fifth',async t=>{
 const call=controls(t),admin=call('admin');
 await admin({action:'login'});
 for(let i=0;i<5;i++){
   const user=call('worker'+i);await user({action:'login'});
   const {path}=await user({action:'ticket'});
   const {id}=await user({action:'submit',kind:'merchant',campusId:'jinming',venueId:'beiyuan',floor:'一楼',windowName:'4号窗口 · 早餐',fileID:'cloud://test/'+path});
   const request=admin({action:'review',id,verdict:'approved'});
   if(i<4)await request;else await assert.rejects(request,/4 位/);
 }
 await assert.rejects(admin({action:'adminCatalog',op:'addWindow',campusId:'jinming',venueId:'beiyuan',floor:'一楼',windowName:'04号窗口 · 其他'}),/编号/);
});
