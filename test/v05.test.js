const {test}=require('node:test');const assert=require('node:assert/strict');const {handler,hash}=require('../cloudfunctions/campus/domain');const {openStore}=require('../preview/database.cjs');const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function setup(t,opts={}){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hxf5-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const store=openStore(path.join(dir,'db'));const media={path:v=>v.split(':').at(-1),upload:async()=> 'cloud://test',decode:()=>({}),check:async()=>{},urls:async h=>Object.fromEntries(h.map(v=>[v,'https://example.com/private']))};const make=who=>handler({store,media,openId:who,isAdmin:who=>who==='admin',moderation:async()=>{},...opts});return {store,make};}
const scope={campusId:'jinming',venueId:'beiyuan',floor:'一楼',windowName:'8号窗口'};
test('137-row cloud menu submission, admin edits, checkpointed approval and single contribution',async t=>{const {make,store}=setup(t);const u=make('u'),a=make('admin');await u({action:'login'});await a({action:'login'});const rows=Array.from({length:137},(_,i)=>({name:'菜品'+i,price:'8'}));const {id}=await u({action:'submit',kind:'menu',...scope,rows});assert.equal((await store.get('submissions',id)).rows.length,137);await assert.rejects(u({action:'review',id,verdict:'approved'}),/管理员/);const edited=rows.map((x,i)=>i===0?{name:'更正菜品',price:'9.5'}:x);const first=await a({action:'review',id,verdict:'approved',edits:{rows:edited,windowName:'9号窗口'}});assert.equal(first.more,true);assert.equal(first.processed,8);assert.equal((await a({action:'queue',status:'processing'})).items[0].id,id);let r=first;while(r.more)r=await a({action:'review',id,verdict:'approved',resume:true});assert.equal(r.processed,137);assert.equal(await store.count('dishes',{windowName:'9号窗口'}),137);assert.equal(await store.count('revisions',{submissionId:id}),137);const e=(await a({action:'queue',status:'approved'})).items[0];assert.equal(e.original.rows[0].name,'菜品0');assert.equal(e.rows[0].price,950);assert.equal(e.status,'approved');assert.equal((await a({action:'review',id,verdict:'approved',resume:true})).processed,137);assert.equal((await u({action:'ranking',campusId:'jinming'}))[0].count,1);});
test('admin approval history and owner-only exact submission lookup',async t=>{const {make}=setup(t);const a=make('admin'),u=make('u'),v=make('v');for(const p of [a,u,v])await p({action:'login'});const {id}=await u({action:'submit',kind:'venue',campusId:'jinming',venueName:'测试食堂',floor:'一楼'});await a({action:'review',id,verdict:'approved',edits:{venueName:'更正食堂'}});assert.equal((await a({action:'queue',status:'all'})).items[0].status,'approved');assert.equal((await u({action:'history',id})).items[0].title,'更正食堂');assert.equal((await v({action:'history',id})).items.length,0);});
test('profile updates only authenticated owner, private avatar ownership and purpose',async t=>{const {make}=setup(t);const u=make('u'),v=make('v');await u({action:'login'});await v({action:'login'});const {fileID}=await u({action:'uploadImage',purpose:'avatar',image:'x'});await assert.rejects(v({action:'updateProfile',name:'盗用',fileID}),/无效/);const r=await u({action:'updateProfile',name:'小饭友',fileID,role:'admin'});assert.equal(r.account.name,'小饭友');assert.equal(r.account.role,'student');assert.ok(r.account.avatar);assert.notEqual((await v({action:'account'})).account.name,'小饭友');const other=await u({action:'uploadImage',purpose:'menu',image:'x'});await assert.rejects(u({action:'updateProfile',name:'测试',fileID:other.fileID}),/用途/);});
test('staff certification can be submitted by admin; merchant activity requires approved scope and review',async t=>{const {make}=setup(t);const u=make('u'),a=make('admin');await u({action:'login'});await a({action:'login'});const activity={action:'submit',kind:'activity',...scope,activityTitle:'新品',activityBody:'周五供应'};await assert.rejects(u(activity),/认证窗口/);const f=await u({action:'uploadImage',purpose:'merchant',image:'x'});const claim=await u({action:'submit',kind:'merchant',...scope,fileID:f.fileID});await a({action:'review',id:claim.id,verdict:'approved'});assert.equal((await u({action:'account'})).account.role,'merchant');await assert.rejects(u({...activity,windowName:'9号窗口'}),/认证窗口/);const e=await u(activity);assert.equal((await u({action:'activities',campusId:'jinming'})).items.length,0);await a({action:'review',id:e.id,verdict:'approved',edits:{activityBody:'周五中午供应'}});assert.equal((await u({action:'activities',campusId:'jinming'})).items[0].body,'周五中午供应');const pic=await a({action:'uploadImage',purpose:'merchant',image:'x'});const ac=await a({action:'submit',kind:'merchant',...scope,windowName:'10号窗口',fileID:pic.fileID});await a({action:'review',id:ac.id,verdict:'approved'});assert.equal((await a({action:'account'})).account.role,'admin');assert.equal((await a({action:'account'})).account.approvedMerchant,true);});
test('compact seven-day labels and grouped AI meal titles retain original records',()=>{const nutrition=require('../apps/miniprogram/services/nutrition');const {summarize}=require('../apps/miniprogram/services/records');const day='2026-12-07',meal={id:'1',day,name:'粉条、豆芽、蔬菜',calories:595,cents:null,items:[{name:'粉条'},{name:'豆芽'},{name:'蔬菜'}]};const last=nutrition.week([meal],day).at(-1);assert.equal(last.label,'12/7');assert.equal(last.count,1);assert.ok(!('kcal' in last));assert.equal(meal.calories,595);assert.equal(summarize([meal],day).rows[0].displayName,'粉条、豆芽 等3项');assert.equal(meal.name,'粉条、豆芽、蔬菜');});

test('admin publishes a menu immediately and only deletes the confirmed window in its campus',async t=>{
  const {make,store}=setup(t), a=make('admin'), u=make('student');
  for(const actor of [a,u]) await actor({action:'login'});
  const input={action:'submit',kind:'menu',...scope,rows:[{name:'粥',price:'3'},{name:'饼',price:'2'}]};
  for(const result of [await u({...input,admin:true}),await a({...input,studentView:true})]){
    assert.equal((await store.get('submissions',result.id)).status,'pending');
  }
  const saved=await a(input);
  assert.equal(saved.status,'approved');
  const wid=hash([scope.venueId,scope.floor,scope.windowName].join('\n'));
  assert.equal(await store.count('dishes',{windowId:wid}),2);
  const other=await a({...input,windowName:'9号窗口'});
  assert.equal(other.status,'approved');
  const del={action:'adminCatalog',op:'deleteWindow',id:wid,scopeCampus:'jinming',confirmName:scope.windowName};
  await assert.rejects(u({...del,admin:true}),/管理员/);
  await assert.rejects(a({...del,studentView:true}),/管理员/);
  await assert.rejects(a({...del,scopeCampus:'minglun'}),/校区/);
  await assert.rejects(a({...del,confirmName:'9号窗口'}),/刷新/);
  assert.equal((await a(del)).deletedDishes,2);
  assert.equal(await store.get('windows',wid),null);
  assert.equal(await store.count('dishes',{windowId:wid}),0);
  assert.equal(await store.count('dishes',{windowName:'9号窗口'}),2);
  assert.equal(await store.count('revisions',{targetId:wid,action:'deleteWindow'}),1);
  assert.equal((await a({...input,windowName:'8号窗口 · 新店'})).status,'approved');
});

test('recovery is scoped to owner and campus and does not repeat menu inference',async t=>{
 let runs=0;
 const {make}=setup(t,{parseMenuPhoto:async()=>{runs++;return [{name:'豆浆',price:'2'}]}});
 const a=make('admin'),b=make('b');
 for(const f of [a,b])await f({action:'login'});
 const args={scopeCampus:'jinming',requestKey:'abcdefabcdefabcdef01'};
 const status={...args,action:'operationStatus',operation:'uploadImage'};
 const photo=await a({...args,action:'uploadImage',purpose:'windowPhoto',image:'x'});
 assert.deepEqual((await a(status)).value,photo);
 assert.equal((await b(status)).done,false);
 assert.equal((await a({...status,scopeCampus:'minglun'})).done,false);
 await assert.rejects(a({...args,...photo,action:'parseMenuPhoto'}),/功能不可用/);
 assert.equal(runs,0);
 const saved=await a({...args,...scope,action:'submit',kind:'window'});
 assert.equal((await a({...status,operation:'submit'})).value.id,saved.id);
});

test('admin quota exemption, private byline, photo-only approval and review count',async t=>{
 const {make,store}=setup(t),a=make('admin'),u=make('student');
 await a({action:'login'});await u({action:'login'});
 for(let i=0;i<62;i++)await a({action:'uploadImage',purpose:'windowPhoto',image:'x'});
 assert.equal(await store.count('ocrQuota',{}),0);
 const {fileID}=await u({action:'uploadImage',purpose:'menu',image:'x'});
 const {id}=await u({action:'submit',kind:'menu',...scope,fileID,coverFileID:fileID,rows:[]});
 const news={action:'reviewNews',scopeCampus:'jinming'};
 assert.equal((await a(news)).pending,1);
 assert.equal((await u(news)).pending,0);
 const queue=await a({action:'queue',id});
 assert.ok(queue.items[0].submitterCode);
 assert.equal(queue.items[0].owner,undefined);
 assert.equal((await u({action:'history',id})).items[0].submitter,undefined);
 await assert.rejects(a({action:'review',id,verdict:'approved'}),/补录/);
 await a({action:'review',id,verdict:'approved',edits:{rows:[{name:'饼',price:'2'}]}});
 assert.equal((await a(news)).pending,0);
 assert.equal((await u(news)).latest.id,id);
 for(let i=1;i<30;i++)await u({action:'uploadImage',purpose:'photo',image:'x'});
 await assert.rejects(u({action:'uploadImage',purpose:'photo',image:'x',admin:true}),/上限/);
});
