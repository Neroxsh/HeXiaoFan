const test=require('node:test'),assert=require('node:assert/strict');
const {config,ENV_ID,APP_ID}=require('../cloudfunctions/campus/cloud-config');
const {mediaAdapter,decode,path}=require('../cloudfunctions/campus/media');
const {handler}=require('../cloudfunctions/campus/domain');
const {openStore}=require('../preview/database.cjs');
const fs=require('node:fs'),os=require('node:os'),p=require('node:path');
const image='/9j/AAAAAAABAAAA'; // minimal mocked JPEG header; not an actual photograph
const now=Date.parse('2026-12-07T12:00:00Z');
test('deployment ignores old model flags and keeps the existing app and feature switches',()=>{
 const c=config({HXF_AI_ENABLED:'1',HXF_MENU_VISION:'1',HXF_MEAL_MODEL:'old',HXF_RATINGS_ENABLED:'1'},now);
 assert.deepEqual(c,{appId:APP_ID,envId:ENV_ID,bucket:'hxf-private',ratingsEnabled:true,activitiesEnabled:false});
});
test('image validation rejects external references, oversized images and unsupported bytes',()=>{assert.equal(decode(image).extension,'jpg');assert.throws(()=>decode('https://example.com/image.jpg'));assert.throws(()=>decode('a'.repeat(1800004)));assert.throws(()=>decode('AAAAAAAAAAAAAAAA'));assert.equal(path('cloud://private/image.jpg'),'');});
test('private upload ownership, purpose isolation and actual SDK fileID resolution',async t=>{const dir=fs.mkdtempSync(p.join(os.tmpdir(),'hxfcloud-'));t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));const store=openStore(p.join(dir,'db'));let uploaded;const cloud={uploadFile:async req=>{uploaded=req;return {fileID:'cloud://opaque-actual-file'}},getTempFileURL:async ({fileList})=>({fileList:fileList.map(fileID=>({fileID,tempFileURL:'https://example.com/signed'}))})};const media=mediaAdapter(cloud,store,'hxf-private');const make=openId=>handler({store,media,openId,isAdmin:()=>false,recognize:async()=>[{name:'米饭',price:'2'}],dailyBudget:30});const a=make('a'),b=make('b');await a({action:'login'});await b({action:'login'});const {fileID}=await a({action:'uploadImage',purpose:'menu',image});assert.match(uploaded.cloudPath,/^hxf-private\/incoming\/[a-z0-9]+\.jpg$/);assert.equal(await media.resolve(fileID),'cloud://opaque-actual-file');await assert.rejects(b({action:'recognize',fileID}),/功能不可用/);
await assert.rejects(a({action:'recognizeMeal',fileID}),/功能不可用/);
await assert.rejects(a({action:'ticket'}),/新版/);
await assert.rejects(a({action:'uploadImage',purpose:'meal',image}),/用途无效/);
});

test('桌面端只接收菜单草稿，拒绝空白、重复或带有换行的菜名',()=>{
 const agent=require('../apps/admin/agent.cjs');
 assert.throws(()=>agent.clean([{name:'牛肉面',price:'9'},{name:'牛肉 面',price:'8'}]));
 assert.throws(()=>agent.clean([{name:'菜\n注入',price:'9'}]));
 assert.throws(()=>agent.clean([]));
 assert.deepEqual(agent.clean([{name:'面',price:null}]),[{name:'面',price:''}]);
 for(const s of ['apps/admin/rapid.py','cloudfunctions/campus/menu-photo.js','apps/miniprogram/services/menu-photo.js']) assert.ok(!fs.existsSync(p.resolve(__dirname,'..',s)));
});


test('merchant admin maintains other windows, ordinary merchant cannot spoof admin',async t=>{
 const root=fs.mkdtempSync(p.join(os.tmpdir(),'hxf-admin-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 const store=openStore(p.join(root,'db'));
 const make=openId=>handler({store,openId,isAdmin:id=>id==='root',moderation:async()=>{}});
 const a=make('root'),u=make('merchant');
 for(const actor of [a,u]){
   const {account}=await actor({action:'login'});
   await store.put('accounts',account.id,{...(await store.get('accounts',account.id)),approvedMerchant:true,venueId:'beiyuan',floor:'一楼',windowName:'自家'});
 }
 const scope={campusId:'jinming',venueId:'beiyuan',floor:'一楼',windowName:'其他窗口'};
 const menu={action:'submit',kind:'menu',...scope,rows:[{name:'汤',price:'1'}],studentView:true,admin:true};
 await assert.rejects(u(menu),/自己窗口/);
 assert.equal((await a({action:'account'})).account.role,'admin');
 assert.equal((await a({action:'account',studentView:true})).account.role,'student');
 const {id}=await a(menu);
 await a({action:'review',id,verdict:'approved'});
 const activity={action:'submit',kind:'activity',...scope,activityTitle:'新品',activityBody:'周五供应',adminOrigin:true};
 await assert.rejects(u(activity),/认证窗口/);
 const post=await a(activity);
 assert.equal(post.status,'approved');
 assert.equal((await store.get('submissions',post.id)).status,'approved');
});