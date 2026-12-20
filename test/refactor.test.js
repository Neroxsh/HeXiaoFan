const test=require('node:test');const assert=require('node:assert/strict');const {clean}=require('../apps/admin/agent.cjs');const {visible,top}=require('../cloudfunctions/campus/ratings');const {handler,hash}=require('../cloudfunctions/campus/domain');const {openStore}=require('../preview/database.cjs');const {mkdtempSync,rmSync}=require('node:fs');const {tmpdir}=require('node:os');const {join}=require('node:path');
const fixture=require('./fixtures/real-menu-transcriptions.json'); 
for(const f of fixture)test('真实菜单转录通过桌面端草稿校验 '+f.name,()=>{
 const original=f.rows.flat().map(([name,price])=>({name,price:String(parseFloat(price))}));
 assert.deepEqual(clean(original),original);
});
test('scores protect both dishes and windows and top half ranks eligible objects',()=>{assert.deepEqual(visible({count:5,sum:10},'window'),{count:5,score:null});assert.deepEqual(visible({count:5,sum:10},'dish'),{count:5,score:null});assert.equal(visible({count:5,sum:35},'window').score,7);assert.equal(visible({count:4,sum:40},'dish').score,null);const rows=[{id:'a',targetId:'a',count:5,sum:45},{id:'b',targetId:'b',count:5,sum:35},{id:'c',targetId:'c',count:5,sum:30},{id:'d',targetId:'d',count:5,sum:20}];assert.deepEqual(top(rows,'dish').map(x=>x.id),['a']);});
test('菜单助手将未知价格留空并拒绝非数字价格',()=>{
 assert.deepEqual(clean([{name:'米饭',price:null}]),[{name:'米饭',price:''}]);
 assert.throws(()=>clean([{name:'坏值',price:'abc'}]));
});
function setup(t){const root=mkdtempSync(join(tmpdir(),'hxf-new-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const store=openStore(join(root,'db.json'));let n=0;const make=(id)=>handler({store,openId:id,isAdmin:x=>x==='admin',media:{path:f=>f.split('/').at(-1).split('.')[0],check:async()=>{},urls:async()=>({})},recognize:async()=>[{name:'饭',price:'5'}],recognizeMeal:async()=>{n++;if(n===1)throw Error('模拟失败');return {items:[{name:'米饭',grams:100,kcal:116,low:90,high:140}]};},dailyBudget:30});return {store,make};}
test('previous clients cannot submit meal recognition jobs or consume model quotas',async t=>{
 const {make}=setup(t),u=make('u');await u({action:'login'});
 for(const action of ['quota','recognizeMeal'])await assert.rejects(u({action}),/功能不可用/);
});
test('ratings update without inflating count, low window aggregate never exposed',async t=>{const {make,store}=setup(t);await store.put('windows','win',{id:'win',campusId:'jinming',venueId:'beiyuan',floor:'一楼',windowName:'样例'});await store.put('dishes','dish',{id:'dish',campusId:'jinming',venueId:'beiyuan',floor:'一楼',windowName:'样例',name:'饭',price:500});for(let i=0;i<5;i++){const u=make('u'+i);await u({action:'login'});await u({action:'rate',kind:'window',id:'win',score:2});await u({action:'rate',kind:'dish',id:'dish',score:2});}const u=make('u0');await u({action:'rate',kind:'dish',id:'dish',score:7});const d=await u({action:'ratingDetail',id:'dish'});assert.equal(d.count,5);assert.equal(d.score,null);assert.equal(d.myScore,7);const w=await u({action:'windowInfo',id:'win'});assert.equal(w.window.score,null);assert.equal(w.window.rating,undefined);const publicDish=await u({action:'dish',id:'dish'});assert.equal(publicDish.dish.rating,undefined);assert.equal(publicDish.dish.score,null);assert.deepEqual((await u({action:'foodRanking',kind:'window',campusId:'jinming'})).items,[]);});
