const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {match,candidates,collect}=require('../apps/miniprogram/services/recommend');
const {visible}=require('../cloudfunctions/campus/ratings');
const sample=(id,name,extra={})=>({id,name,campusId:'jinming',venueName:'北苑餐厅',floor:'一楼',windowName:'1号窗口',price:500,...extra});
test('recommendations use only current-campus, active, distinct matching dishes; exclude flavored drinks',()=>{
 const rows=[sample('a','清炒上海青'),sample('b','番茄鸡蛋面'),sample('c','牛肉面'),sample('d','小白菜',{campusId:'minglun'}),sample('e','凉拌黄瓜',{archived:true}),sample('a','清炒上海青')];
 assert.deepEqual(candidates(rows,'veg','jinming').map(x=>x.id),['a','b']);assert.equal(match('牛奶奶茶','dairy'),false);assert.equal(match('纯牛奶','dairy'),true);assert.equal(match('苹果果汁','fruit'),false);assert.equal(match('豆腐','protein'),true);assert.equal(match('米饭','invalid'),false);
});
test('recommendation search continues past empty pages, is bounded and detects cursor loops',async()=>{
 const calls=[];const pages={start:{items:[],next:'a'},a:{items:[sample('d','青菜')],next:'b'},b:{items:[],next:'c'},c:{items:[sample('e','小白菜')],next:null}};
 const fetch=async p=>{assert.equal(p.campusId,'jinming');calls.push(p.after);return pages[p.after||'start'];};
 const first=await collect(fetch,'jinming');assert.deepEqual(calls,[null,'a','b']);assert.equal(first.next,'c');assert.equal(first.done,false);assert.equal(first.items.length,1);const rest=await collect(fetch,'jinming',first.next);assert.equal(rest.done,true);assert.equal(rest.items[0].id,'e');await assert.rejects(collect(async()=>({items:[],next:'a'}),'jinming','a'),/分页异常/);
});
test('window score protection uses raw mean and public UI explicitly suppresses scores below seven',()=>{
 assert.equal(visible({sum:34,count:5},'window').score,null);assert.equal(visible({sum:69.9,count:10},'window').score,null);assert.equal(visible({sum:35,count:5},'window').score,7);assert.equal(visible({sum:10,count:1},'window').score,null);
 const root=path.join(__dirname,'../apps/miniprogram/pages/menu');const w=fs.readFileSync(root+'/index.wxml','utf8');const css=fs.readFileSync(root+'/index.wxss','utf8');assert.match(w,/item\.score >= 7/);assert.match(css,/\.window-grid\{grid-template-columns:repeat\(3/);assert.match(w,/class="window-score"/);
});
test('diary recommendation routes to a dedicated page and loads actual catalog rows using existing cloud action',async()=>{
 const oldWx=global.wx,oldPage=global.Page,oldApp=global.getApp;let page,route;const calls=[];const records=[{day:'2026-12-06',name:'米饭'},{day:'2026-12-06',name:'鸡蛋'},{day:'2026-12-07',name:'牛肉面'}];
 try{global.getApp=()=>({globalData:{demo:false}});global.wx={getStorageSync:key=>key.endsWith(':meals')?records:'',setStorageSync(){},navigateTo:({url})=>{route=url;},cloud:{callFunction:async({data})=>{calls.push(data);assert.equal(data.action,'dishes');return {result:{items:[sample('x','清炒上海青'),sample('y','纯牛奶'),sample('z','青菜',{campusId:'minglun'})],next:null}};}}};global.Page=p=>{page={...p,data:structuredClone(p.data),setData(patch){Object.assign(this.data,patch);}};};
 const diary=require.resolve('../apps/miniprogram/pages/diary/index');delete require.cache[diary];require(diary);page.data.day='2026-12-07';page.findFood({currentTarget:{dataset:{group:'veg'}}});assert.equal(route,'/pages/recommend/index?group=veg&day=2026-12-07');
 const rec=require.resolve('../apps/miniprogram/pages/recommend/index');delete require.cache[rec];require(rec);await page.onLoad({group:'veg',day:'2026-12-07'});assert.equal(calls.length,1);assert.equal(calls[0].campusId,'jinming');assert.deepEqual(page.data.items.map(x=>x.id),['x']);page.choose({currentTarget:{dataset:{id:'dairy'}}});assert.deepEqual(page.data.items.map(x=>x.id),['y']);page.open({currentTarget:{dataset:{id:'y'}}});assert.equal(route,'/pages/dish/index?id=y');
 }finally{global.wx=oldWx;global.Page=oldPage;global.getApp=oldApp;}
});

test('window list uses restrained inline rating and activity affordances, not overlay badge; correct photo asset present',()=>{
 const root=path.join(__dirname,'../apps/miniprogram');const w=fs.readFileSync(root+'/pages/menu/index.wxml','utf8');const css=fs.readFileSync(root+'/pages/menu/index.wxss','utf8');
 assert.match(w,/class="score-value"/);assert.match(w,/class="score-mark">★/);assert.match(w,/item.score >= 7/);assert.match(w,/class="window-activity"[^>]*bindtap="windowDetail"/);assert.doesNotMatch(w,/event-mark|event-dot/);assert.doesNotMatch(css,/\.window-score\{[^}]*position:absolute/);
 assert.ok(fs.statSync(root+'/assets/activity-tag.png').size>100);const merchant=fs.readFileSync(path.join(__dirname,'../design/guide-merchant.svg'),'utf8');assert.match(merchant,/three-quarter perspective/);assert.equal((merchant.match(/<path data-pan="\d"/g)||[]).length,6);assert.match(merchant,/stainless side shelf/);
});
