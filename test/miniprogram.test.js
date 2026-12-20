const { readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const { beforeEach, test } = require('node:test');
const { describeDish } = require('../apps/miniprogram/services/catalog');
const { chinaDay, validateMeal } = require('../apps/miniprogram/services/records');

const root = resolve(__dirname, '..');
const mini = resolve(root, 'apps/miniprogram');
const dish = {
  id: 'test-dish', name: '测试菜', campusId: 'jinming', venueName: '北苑餐厅',
  floor: '一楼', windowName: '测试窗口', portion: '', price: 920
};

let storage;
let route;
let cloud;
function loadPage(pageName) {
  const modulePath = require.resolve('../apps/miniprogram/pages/' + pageName + '/index');
  delete require.cache[modulePath];
  let page;
  global.Page = (options) => { page = { ...options, data: structuredClone(options.data) }; };
  require(modulePath);
  page.setData = (changes) => {
    for (const [key, value] of Object.entries(changes)) {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
      const parent = parts.slice(0, -1).reduce((data, part) => data[part], page.data);
      parent[parts.at(-1)] = value;
    }
  };
  return page;
}

function event(value, dataset = {}) { return { detail: { value }, currentTarget: { dataset } }; }

beforeEach(() => {
  storage = new Map();
  route = '';
  cloud = async ({ action }) => action === 'dish' ? { dish } : { error: '未连接测试服务' };
  global.wx = {
    getFileSystemManager:()=>({readFile:({success})=>success({data:'/9j/AAAAAAABAAAA'})}),
    getStorageSync: (key) => structuredClone(storage.get(key) ?? ''),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    showActionSheet: ({ success }) => success({ tapIndex: 1 }),
    showModal: ({ success }) => success({ confirm: true }),
    showToast() {},
    navigateTo: ({ url }) => { route = url; },
    redirectTo: ({ url }) => { route = url; },
    navigateBack: () => { route = 'back'; },
    cloud: {
      callFunction: async ({ data }) => ({ result: await cloud(data) }),
      uploadFile: async () => ({ fileID: 'test-file' })
    },
    chooseMedia: ({ success }) => success({ tempFiles: [{ tempFilePath: 'test.jpg' }] })
  };
});

test('all ten native pages resolve and bind their documented handlers', () => {
  const project = JSON.parse(readFileSync(resolve(root, 'project.config.json'), 'utf8'));
  assert.equal(resolve(root, project.miniprogramRoot), mini);
  const app = JSON.parse(readFileSync(resolve(mini, 'app.json'), 'utf8'));
  assert.deepEqual(app.tabBar.list.map((tab) => tab.text), ['食堂', '手帐', '共建', '我的']);
  assert.equal(app.darkmode, false);
  assert.ok(existsSync(resolve(mini, app.sitemapLocation)));
  for (const tab of app.tabBar.list) {
    assert.ok(app.pages.includes(tab.pagePath));
    for (const icon of [tab.iconPath, tab.selectedIconPath]) {
      const image = readFileSync(resolve(mini, icon));
      assert.ok(image.length < 40 * 1024);
      assert.ok(image.readUInt32BE(16) <= 81 && image.readUInt32BE(20) <= 81);
    }
  }
  for (const path of [...app.pages,...app.subPackages.flatMap(p=>p.pages.map(n=>p.root+'/'+n))]) {
    const page = loadPage(path.split('/')[1]);
    JSON.parse(readFileSync(resolve(mini, path + '.json'), 'utf8'));
    const wxml = readFileSync(resolve(mini, path + '.wxml'), 'utf8');
    for (const [, handler] of wxml.matchAll(/\bbind\w+="(\w+)"/g)) assert.equal(typeof page[handler], 'function', path + ' is missing ' + handler);
  }
});

test('only verified venues seed the campus directory and venue links open menus', async () => {
  const canteen = loadPage('canteen');
  await canteen.onShow();
  assert.deepEqual(canteen.data.venues.map((venue) => venue.name), ['北苑餐厅', '教苑餐厅']);
  assert.deepEqual(canteen.data.dishes, []);
  canteen.openVenue(event('', { id: 'beiyuan' }));
  assert.equal(route, '/pages/menu/index?id=beiyuan');
  canteen.selectCampus();
  assert.equal(route,"/pages/schools/index");
  require("../apps/miniprogram/services/local").selectCampus(require("../apps/miniprogram/services/catalog").campuses[1]);
  await canteen.onShow();
  assert.equal(canteen.data.campus.id, 'minglun');
  assert.deepEqual(canteen.data.venues, []);
});

test('dish favorites and quick meals retain their original campus', async () => {
  const page = loadPage('dish');
  await page.onLoad({ id: dish.id });
  page.favorite();
  assert.equal(page.data.saved, true);
  page.logMeal();
  assert.equal(route, '/pages/meal/index?dishId=test-dish');
  const profile = loadPage('profile');
  await profile.onShow();
  assert.equal(profile.data.favorites[0].campusId, 'jinming');
  const meal = loadPage('meal');
  meal.onLoad({ dishId: dish.id });
  assert.equal(meal.data.form.name, dish.name);
  meal.save();
  meal.save();
  const diary = loadPage('diary');
  diary.onShow();
  assert.equal(diary.data.summary.count, 1);
  assert.equal(diary.data.summary.spent, '9.20');
  assert.equal(diary.data.summary.rows[0].campusName, describeDish(dish).campusName);
});

test('locally parsed menus can be corrected and submitted with campus, floor and window', async () => {
  let submitted;
  cloud = async (data) => {
    if (data.action === 'venues') return [{ id: 'beiyuan', name: '北苑餐厅' }];
    if (data.action === 'account') return { account: { role: 'student' } };
    if (data.action === 'uploadImage') return {fileID:'hxfmedia:test'};
    if (data.action === 'recognize') assert.fail('no inference');
    if (data.action === 'submit') { submitted = data; return { id: 'result' }; }
    throw Error(data.action);
  };
  const page = loadPage('submit');
  await page.onLoad({ venue: 'beiyuan', floor: '一楼' });
  page.pasteInput(event('原菜名 10元'));
  page.parsePasted();
  await page.pick();
  assert.equal(page.data.rows[0].name,'原菜名');
  page.changeRow(event('更正菜名', { index: 0, field: 'name' }));
  page.field(event('第一窗口', { field: 'windowName' }));
  await page.submit();
  assert.equal(submitted.rows[0].name, '更正菜名');
  assert.equal(submitted.windowName, '第一窗口');
  assert.equal(submitted.venueId, 'beiyuan');
  assert.equal(route, '/pages/submissions/index?id=result');
});

test('meal dates follow Beijing midnight and inputs reject invalid dates and decimals', () => {
  assert.equal(chinaDay(new Date('2025-03-01T15:59:59Z')), '2025-03-01');
  assert.equal(chinaDay(new Date('2025-03-01T16:00:00Z')), '2025-03-02');
  const base = { name: '米饭', amount: '', calories: '', day: '2025-03-01', type: '午餐', portion: '' };
  assert.equal(validateMeal(base).value.cents, null);
  assert.equal(validateMeal({ ...base, amount: '0' }).value.cents, 0);
  assert.ok(validateMeal({ ...base, amount: '9.225' }).error);
  assert.ok(validateMeal({ ...base, day: '2025-02-30' }).error);
});

test('preview module uses JavaScript rather than JSON requires in the mini program', () => {
  const fs = require('node:fs');
  const walk = dir => fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(resolve(dir,e.name)):[resolve(dir,e.name)]);
  for(const path of walk(mini).filter(p=>p.endsWith('.js'))) {
    const code=readFileSync(path,'utf8');
    assert.doesNotMatch(code,/require\s*\(\s*['"][^'"]+\.json['"]\s*\)/,path);
  }
  assert.equal(existsSync(resolve(mini,'services/demo.js')),false);
  assert.doesNotMatch(readFileSync(resolve(mini,'services/community.js'),'utf8'),/demo\.call|isDemo/);
});

test('auditorium and horizontal browsing persist independently, preserving vertical and modal gestures',()=>{
 const home=loadPage('canteen')
 home.onLoad()
 home.toggleSky()
 function swipe(x,y){
 home.beginSwipe({touches:[{clientX:195,clientY:300}]})
 home.finishSwipe({changedTouches:[{clientX:195+x,clientY:300+y}]})
 }
 swipe(-115,100)
 assert.equal(home.data.section,'food')
 home.setData({ticket:true});swipe(-90,4)
 assert.equal(home.data.section,'food')
 home.setData({ticket:false,hasQuery:true});swipe(-94,1)
 assert.equal(home.data.section,'food')
 home.setData({hasQuery:false});swipe(-100,12)
 const next=loadPage('canteen');next.onLoad()
 assert.equal(next.data.section,'life')
 assert.equal(next.data.dusk,true)
 assert.equal(route,'')
})
test('rating drag clamps to 1..10 and never posts without explicit submit',()=>{
 const page=loadPage('dish')
 let calls=0
 cloud=async()=>{calls++;return {}}
 page.createSelectorQuery=()=>({select(){return this},boundingClientRect(f){this.cb=f;return this},exec(){this.cb({left:20,width:300})}})
 page.beginScore({touches:[{clientX:0}]})
 assert.equal(page.data.score,1)
 page.moveScore({touches:[{clientX:500}]})
 assert.equal(page.data.score,10)
 page.moveScore({touches:[{clientX:271}]})
 assert.equal(page.data.score,9)
 page.endScore()
 page.moveScore({touches:[{clientX:80}]})
 page.selectScore(event('',{score:99}))
 assert.equal(page.data.score,9)
 assert.equal(calls,0)
})
test('returning to a filtered menu keeps pages visible until the same range has refreshed',async()=>{
 const page=loadPage('menu')
 const cursors=[]
 const snapshots=[]
 cloud=async q=>{
  cursors.push(q.after)
  snapshots.push(page.data.items.length)
  assert.equal(q.floor,'二楼')
  assert.equal(q.minScore,8)
  return {items:[{id:q.after?'w2':'w1',name:'米线'}],next:q.after?null:'two'}
 }
 page.setData({venue:{id:'v',campusId:'jinming'},floor:'二楼',scoreIndex:2})
 await page.load();await page.more()
 await page.load(false,true)
 assert.deepEqual(cursors,[null,'two',null,'two'])
 assert.deepEqual(snapshots,[0,1,2,2])
 assert.deepEqual(page.data.items.map(i=>i.id),['w1','w2'])
})
test('repeat meal creates only after confirmation and leaves old details private',async()=>{
 const {write,list}=require('../apps/miniprogram/services/local')
 const source={id:'m',day:chinaDay(),name:'米线',type:'午餐',campusId:'jinming',cents:800,calories:410,photo:'test.jpg',estimated:true,protein:10,fat:6,carbs:60}
 write('meals',[source])
 const d=loadPage('diary')
 await d.onShow()
 assert.equal(d.data.repeatId,'m')
 assert.equal(d.data.grams,76)
 d.repeatMeal();assert.ok(route.includes('repeat=m'))
 const m=loadPage('meal');m.onLoad({repeat:'m',day:chinaDay()})
 assert.equal(m.data.id,'')
 assert.equal(m.data.form.name,'米线')
 assert.equal(list('meals').length,1)
 m.save();m.save()
 const rows=list('meals')
 assert.equal(rows.length,2)
 assert.deepEqual(rows[0],source)
 assert.equal(rows[1].photo,undefined)
 assert.equal(rows[1].protein,undefined)
 assert.notEqual(rows[1].id,'m')
 await d.onShow()
 assert.equal(d.data.receipt,true)
 assert.equal(d.data.macros.partial,true)
 await d.onShow()
 assert.equal(d.data.receipt,false)
})
test('repeat cannot prefill from another campus, stamps count unique dates',async()=>{
 const {write}=require('../apps/miniprogram/services/local')
 write('meals',Array.from({length:8},(_,i)=>({id:String(i),day:chinaDay(),name:'饺子',campusId:'minglun'})))
 const page=loadPage('meal');page.onLoad({repeat:'1'})
 assert.equal(page.data.form,null)
 const profile=loadPage('profile');await profile.onShow();profile.toggleStamps()
 assert.equal(profile.data.bookOpen,true)
 assert.deepEqual(profile.data.milestones.map(x=>x.earned),[false,false,false,false])
 write('campus','minglun')
 await profile.onShow()
 assert.deepEqual(profile.data.milestones.map(x=>x.earned),[true,false,false,false])
})

test('meal library calculates locally, preserves entries on photo changes and never starts a cloud request',async()=>{
 const calls=[]
 cloud=async q=>{calls.push(q.action);throw Error(q.action)}
 const page=loadPage('scanmeal')
 await page.onLoad({})
 page.quickFood(event(null,{index:0}))
 assert.equal(page.data.items[0].grams,'100')
 page.portion(event(null,{i:0,grams:150}))
 assert.equal(page.data.items[0].grams,'150')
 assert.equal(page.data.protein,4)
 await page.pick()
 assert.equal(page.data.photo,'test.jpg')
 assert.equal(page.data.items.length,1)
 await page.save()
 assert.equal(route,'back')
 assert.deepEqual(calls,[])
 const saved=require('../apps/miniprogram/services/local').list('meals')[0]
 assert.equal(saved.protein,4)
 assert.doesNotMatch(JSON.stringify(saved),/kcal|calories|"(low|high)"/i)
})
test('menu text splits locally, appends only new rows and does not overwrite prices or dish ids',()=>{
 const page=loadPage('submit')
 page.setData({rows:[{dishId:'d1',name:'牛肉面',price:'12'}]})
 page.pasteInput(event('牛肉面 9元\n凉拌黄瓜 3.5元'))
 page.parsePasted()
 assert.equal(page.data.editor,true)
 assert.deepEqual(page.data.rows.map(r=>[r.name,r.price]),[['牛肉面','12'],['凉拌黄瓜','3.5']])
 assert.equal(page.data.rows[0].dishId,'d1')
 page.addRow()
 page.closeEditor()
 assert.equal(page.data.rows.length,2)
})
test('short or diagonal ticket drags cancel and a deliberate pull selects once',()=>{
 const home=loadPage('canteen')
 home.setData({pick:{id:'d0'},ticket:true})
 let chosen=0
 home.choosePick=()=>chosen++
 for(const [x,y] of [[2,38],[71,65],[3,78]]){
 const touch={clientX:x,clientY:y}
 home.startTear({touches:[{clientX:0,clientY:0}]})
 home.moveTear({touches:[touch]})
 home.endTear({changedTouches:[touch]})
 assert.equal(home.data.tear,0)
 }
 assert.equal(chosen,1)
})
test('only the menu photo adapter can run inference and meal recognition stays retired',()=>{
 const fs=require('node:fs')
 const check=dir=>{
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
 if(entry.name==='node_modules')continue
 const file=resolve(dir,entry.name)
 if(entry.isDirectory()){check(file);continue}
 if(!/\.(js|wxml)$/.test(file))continue
 const source=fs.readFileSync(file,'utf8');
 assert.doesNotMatch(source,/recognizeMeal|experiments\/vision|HXF_MEAL_/i,file);
 if(file===resolve(root,'cloudfunctions/campus/menu-photo.js')||file===resolve(mini,'services/menu-photo.js'))continue;
 if(dir===mini||file.startsWith(mini+require('node:path').sep))assert.doesNotMatch(source,/HXF_AI_/i,file);
 assert.doesNotMatch(source,/\.ai\s*\(|createModel\s*\(|generateText\s*\(|['"]recognize(?:Meal)?['"]|experiments\/vision|\bdeepseek\b/i,file)
 }
 }
 check(mini);check(resolve(root,'cloudfunctions/campus'))
})

test('historical energy values stay in storage only and are never copied by repeat', async () => {
  const {write,list}=require('../apps/miniprogram/services/local');
  const old={id:'old',day:chinaDay(),name:'米饭',type:'午餐',campusId:'jinming',campusName:'金明校区',
    portion:'100g',cents:150,calories:116,low:80,high:160,estimated:true,items:[{name:'米饭',grams:'100',kcal:116}]};
  write('meals',[old]);
  const diary=loadPage('diary');
  await diary.onShow();
  const edit=loadPage('meal');
  edit.onLoad({id:'old'});
  const repeated=loadPage('meal');
  repeated.onLoad({repeat:'old'});
  assert.doesNotMatch(JSON.stringify([diary.data,edit.data,repeated.data]),/kcal|calories|energyRange|热量/i);
  repeated.save();
  assert.deepEqual(list('meals')[0],old);
  assert.doesNotMatch(JSON.stringify(list('meals')[1]),/kcal|calories|"(low|high)"/i);
  await diary.onShow();
  assert.equal(diary.data.summary.count,2);
  assert.equal(diary.data.week.at(-1).count,2);
  assert.equal(diary.data.summary.spent,'3');
});
test('food and manual entries can be saved without entering energy information',async()=>{
 const scan=loadPage('scanmeal');
 await scan.onLoad({});
 scan.add();
 scan.edit(event('玉米',{i:0,field:'name'}));
 scan.edit(event('120',{i:0,field:'grams'}));
 await scan.save();
 assert.equal(route,'back');
 const row=require('../apps/miniprogram/services/local').list('meals')[0];
 assert.equal(row.name,'玉米');
 assert.equal(row.portion,'120g');
 assert.equal(row.protein,undefined);
 assert.equal(row.calories,undefined);
 for(const page of ['diary','scanmeal','meal']){
  for(const ext of ['wxml','js']){
   assert.doesNotMatch(readFileSync(resolve(mini,'pages',page,'index.'+ext),'utf8'),/热量|千卡|大卡|kcal|calories/i);
  }
 }
});

test('removing a menu filter preserves siblings and search, including on retry',async()=>{
  const page=loadPage('menu');
  const calls=[];
  cloud=async(q)=>{calls.push(q);return {items:[]}};
  page.setData({venue:{id:'v',campusId:'jinming'},priceIndex:2,scoreIndex:1,activityOnly:true,category:'面食',query:'面'});
  await page.load();
  assert.deepEqual(page.data.filters.map(x=>x.key),['category','priceIndex','scoreIndex','activityOnly']);
  await page.removeFilter(event('',{filter:'priceIndex'}));
  assert.equal(page.data.priceIndex,0);
  assert.deepEqual(page.data.filters.map(x=>x.key),['category','scoreIndex','activityOnly']);
  await page.removeFilter(event('',{filter:'venue'}));
  assert.equal(calls.length,2);
  await page.retry();
  assert.deepEqual(calls[1],calls[2]);
  assert.equal(page.data.query,'面');
  await page.clearQuery();
  assert.equal(page.data.query,'');
  assert.equal(page.data.category,'面食');
  assert.equal(page.data.activityOnly,true);
});

test('a pending menu paste is kept for correction and blocks accidental partial submission',async()=>{
  const page=loadPage('submit');
  let called=0;
  cloud=async()=>{called++;return {}};
  page.setData({kind:'menu',rows:[{name:'豆浆',price:'2',id:'a'}]});
  page.pasteInput(event('豆浆 3元'));
  page.parsePasted();
  assert.match(page.data.pasteError,/已录入/);
  page.pasteInput(event('米饭 2元'));
  assert.equal(page.data.pasteError,'');
  await page.submit();
  assert.match(page.data.pasteError,/未录入/);
  assert.equal(page.data.pasted,'米饭 2元');
  assert.equal(called,0);
  page.parsePasted();
  assert.equal(page.data.pasteError,'');
  assert.equal(page.data.editor,true);
  assert.deepEqual(page.data.rows.map(x=>x.name),['豆浆','米饭']);
});

test('empty campus opens a new venue form, editing a profile again preserves changes',()=>{
  loadPage('canteen').addHall();
  assert.equal(route,'/pages/submit/index?kind=venue');
  const p=loadPage('profile');
  p.setData({account:{name:'小河'}});
  p.editProfile();
  p.nameInput(event('小饭'));
  p.editProfile();
  assert.equal(p.data.nameDraft,'小饭');
  assert.equal(p.data.editing,true);
});

test('a score drag reveals the editor once after release and never submits',()=>{
  const p=loadPage('dish');
  const visited=[];
  wx.pageScrollTo=({selector})=>visited.push(selector);
  p.drag={rect:{left:0,width:300}};
  p.slideScore(102);
  p.slideScore(255);
  assert.deepEqual(visited,[]);
  p.endScore();
  assert.deepEqual(visited,['#reviews']);
  p.setScore(8);
  assert.equal(p.data.score,8);
  assert.equal(visited.length,1);
});

test('a delayed review page cannot replace newer ratings or an unsent draft',async()=>{
  const page=loadPage('dish');
  page.targetId='beiyuan';
  page.setData({kind:'venue',rating:{reviews:[{id:'a'}],nextReview:'first'},score:7,comment:'草稿'});
  let finish;
  cloud=async q=>q.after ? new Promise(resolve=>{finish=resolve}) : {enabled:true,reviews:[{id:'fresh'}],myScore:9,myComment:'已保存'};
  const request=page.moreReviews();
  await page.loadRating();
  finish({reviews:[{id:'stale'}]});
  await request;
  assert.equal(page.data.comment,'');
  assert.equal(page.data.reviewsBusy,false);
  assert.deepEqual(page.data.rating.reviews,[{id:'fresh'}]);
  page.setData({'rating.nextReview':'next',comment:'新草稿'});
  cloud=async()=>({reviews:[{id:'fresh'},{id:'b'}]});
  await page.moreReviews();
  assert.equal(page.data.comment,'新草稿');
  assert.deepEqual(page.data.rating.reviews,[{id:'fresh'},{id:'b'}]);
});

test('school first: a campus search, recent entries and remote additions share one university', async()=>{
 const other={id:'c'+'1'.repeat(28),schoolId:'henu',school:'河南大学',name:'测试校区',city:'开封'};
 cloud=async ({action})=>action==='account'?{account:null}:{items:[other,{...other,id:'c'+'2'.repeat(28),school:'其他大学'}]};
 const page=loadPage('schools');
 page.setData({query:'明伦'});
 await page.onLoad();
 assert.deepEqual(page.data.items.map(r=>r.school),['河南大学']);
 await page.openSchool(event(null,{school:'河南大学'}));
 assert.deepEqual(page.data.items.map(r=>r.name),['金明校区','明伦校区','龙子湖校区','测试校区']);
 assert.equal(storage.has('campus'),false);
 page.backSchools();
 assert.equal(page.data.query,'明伦');
 await page.openSchool(event(null,{school:'河南大学'}));
 await page.switchMode(event(null,{mode:'apply'}));
 assert.equal(page.data.draft.school,'河南大学');
 assert.equal(page.data.lockedSchool,true);
});
test('a national preset and a legacy approved campus appear under the same school',async()=>{
 const page=loadPage('schools');
 const school='北京大学';
 cloud=async ({action})=>action==='account'?{account:null}:{items:[{id:'c'+'3'.repeat(28),schoolId:'s123',school,name:'示例校区',city:'北京'}]};
 page.setData({query:school});
 await page.onLoad();
 assert.equal(page.data.items.filter(r=>r.school===school).length,1);
 await page.openSchool(event(null,{school}));
 assert.deepEqual(page.data.items.map(x=>x.name).sort(),['全校','示例校区'].sort());
});


test('a stale cloud cannot overwrite an earlier review',async()=>{
  const page=loadPage('dish');
  page.targetId='existing';
  page.setData({score:7,comment:'草稿',rating:{enabled:true,reviews:[{id:'first',comment:'旧评价'}]}});
  const calls=[];
  cloud=async q=>{calls.push(q.action);return {ok:true}};
  await page.submitRating();
  assert.deepEqual(calls,[]);
  assert.match(page.data.rateError,/版本过旧/);
  assert.equal(page.data.comment,'草稿');
  assert.equal(page.data.rating.reviews[0].comment,'旧评价');
});

test('native detail page posts signed, anonymous and signed again through campus, including after reopening',async t=>{
 const {handler,hash}=require('../cloudfunctions/campus/domain');
 const {openStore}=require('../preview/database.cjs');
 const fs=require('node:fs');
 const dir=fs.mkdtempSync(resolve(require('node:os').tmpdir(),'fantuan-review-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=openStore(resolve(dir,'db'));
 const api=handler({store,openId:'meal-student',isAdmin:()=>false,moderation:async()=>{},
   media:{safePortrait:async()=>true,urls:async()=>({face:'https://example.invalid/avatar'})}});
 await api({action:'login'});
 const uid=hash('meal-student');
 await store.put('accounts',uid,{...await store.get('accounts',uid),name:'林小苗',avatarFile:'face'});
 const w={id:'w111',venueId:'beiyuan',campusId:'jinming',floor:'一楼',venueName:'北苑',venueKind:'食堂',windowName:'一号'};
 await store.put('windows',w.id,w);
 await store.put('dishes','d111',{...w,id:'d111',windowId:w.id,name:'米饭',price:200});
 const service=require('../apps/miniprogram/services/community');
 const writes=[];
 cloud=async q=>{
  assert.notEqual(q.action,'rate');
  if(q.action==='publishReviewV2')writes.push(q.anonymous);
  return api(q);
 };
 for(const [kind,id] of [['window','w111'],['dish','d111']]){
  service.invalidate();
  const page=loadPage('dish');
  page.targetId=id;
  page.setData({kind});
  await page.loadRating();
  for(const score of [9,6,8]){
   assert.equal(page.data.anonymous,false);
   if(score===6)page.toggleAuthor();
   page.selectScore(event(null,{score}));
   page.inputComment(event('评价'+score));
   await page.submitRating();
   assert.equal(page.data.rateError,'');
  }
  service.invalidate();
  const next=loadPage('dish');
  next.targetId=id;
  next.setData({kind});
  await next.loadRating();
  const {reviews,count}=next.data.rating;
  assert.equal(count,1);
  assert.deepEqual(reviews.map(r=>r.score),[8,6,9]);
  assert.deepEqual(reviews.map(r=>r.author),['林小苗',undefined,'林小苗']);
  assert.equal(reviews[0].avatar,'https://example.invalid/avatar');
  assert.equal(reviews[1].avatar,undefined);
  assert.equal(new Set(reviews.map(r=>r.id)).size,3);
 }
 assert.deepEqual(writes,[false,true,false,false,true,false]);
 service.invalidate();
});

test('profile author email is visible and copied on tap',()=>{
  const page=loadPage('profile');
  let copied;
  wx.setClipboardData=({data,success})=>{copied=data;success();};
  page.copyAuthorEmail();
  assert.equal(copied,'contact@example.org');
});


test('window cover uploads keep the original frame and skip canvas and recompression',async()=>{
 const c=require('../apps/miniprogram/services/community');
 const sent=[];
 let conversions=0;
 wx.createOffscreenCanvas=wx.compressImage=()=>{conversions++;throw Error('unexpected')};
 wx.chooseMedia=({sizeType,success})=>{assert.deepEqual(sizeType,['compressed']);success({tempFiles:[{tempFilePath:'wide.jpg',size:320000}]})};
 cloud=async q=>{sent.push(q);return {fileID:q.purpose}};
 for(const kind of ['window','windowPhoto','windowEdit','menu']){
   const f=await c.choosePhoto(kind);
   await c.upload(f,kind==='menu'?'menu':'windowPhoto');
 }
 assert.equal(conversions,0);
 assert.equal(sent.length,4);
 assert(sent.every(q=>q.image==='/9j/AAAAAAABAAAA'));
 assert.match(readFileSync(resolve(mini,'pages/dish/index.wxml'),'utf8'),/kind==='window'\?'aspectFit':'aspectFill'/);
});
test('oversize window photos use first fitting encoding, always from original',async()=>{
 const c=require('../apps/miniprogram/services/community');
 const qualities=[];
 wx.compressImage=({src,quality,success})=>{assert.equal(src,'wide.jpg');qualities.push(quality);success({tempFilePath:String(quality)})};
 wx.getFileSystemManager=()=>({readFile:({filePath,success})=>success({data:'/9j/'+ 'A'.repeat(filePath==='80'?460000:820000)})});
 cloud=async q=>({fileID:'kept'});
 let photo;cloud=async q=>{photo=q;return {fileID:'kept'}};
 await c.upload({tempFilePath:'wide.jpg',size:9000000},'windowPhoto');
 assert.deepEqual(qualities,[88,84,80]);
 assert.equal(photo.image.length,460004);
});

test('large portrait menu preserves frame and recovers upload timeout without sending bytes twice',async()=>{
 const c=require('../apps/miniprogram/services/community');
 wx.getImageInfo=({success})=>success({width:3000,height:4000});
 wx.compressImage=({compressedWidth,compressedHeight,src,success})=>{
   assert.equal(src,'portrait');assert.equal(compressedWidth,1920);assert.equal(compressedHeight,2560);
   success({tempFilePath:'small'});
 };
 wx.getFileSystemManager=()=>({readFile:({success})=>success({data:'/9j/'+'A'.repeat(420000)})});
 const seen=[];
 cloud=async q=>{
   seen.push(q);
   if(q.action==='uploadImage')throw {errCode:-404012};
   return {done:true,value:{fileID:'recovered'}};
 };
 assert.equal(await c.upload({tempFilePath:'portrait',size:6000000},'windowPhoto'),'recovered');
 assert.deepEqual(seen.map(x=>x.action),['uploadImage','operationStatus']);
 assert.equal(seen[1].image,undefined);
 assert.equal(seen[1].requestKey,seen[0].requestKey);
});

test('an unconfirmed photo transfer retries once with the same idempotency key',async()=>{
 const c=require('../apps/miniprogram/services/community');
 const sent=[];
 cloud=async q=>{
   sent.push(q);
   if(sent.length===1)throw {errCode:-404012};
   return q.action==='operationStatus'?{done:false}:{fileID:'ok'};
 };
 assert.equal((await c.call('uploadImage',{purpose:'menu',image:'bytes'})).fileID,'ok');
 assert.deepEqual(sent.map(q=>q.action),['uploadImage','operationStatus','uploadImage']);
 assert.ok(sent[0].requestKey && sent[0].requestKey===sent[2].requestKey);
});

test('dish placeholders always use the tray and real photos remain available',()=>{
  for(const name of ['烩面','米饭','包子','水果茶','苹果','新品']) {
    assert.equal(describeDish({...dish,name}).felt,'tray');
  }
  assert.equal(describeDish({...dish,photo:'real.jpg'}).photo,'real.jpg');
});

test('menu photo submits once with no model or duplicate cover, draft rows stay optional',async()=>{
 const page=loadPage('submit'),sent=[];
 page.setData({kind:'menu',campusId:'jinming',venueId:'beiyuan',venueName:'北苑',floor:'一楼',windowName:'窗口',editMenu:false,pasted:'',rows:[{name:'',price:''}],deletedIds:[]});
 wx.chooseMedia=({success})=>success({tempFiles:[{tempFilePath:'x',size:123}]});
 cloud=async q=>{sent.push(q);return q.action==='uploadImage'?{fileID:'ticket'}:{id:'sub'}};
 await page.pick();await page.submit();
 assert.deepEqual(sent.map(q=>q.action),['uploadImage','submit']);
 assert.equal(sent[1].fileID,'ticket');assert.equal(sent[1].coverFileID,'ticket');assert.deepEqual(sent[1].rows,[]);
});
test('review badge clears and new approval celebrates once across tabs',async()=>{
 const service=require('../apps/miniprogram/services/review-news');
 const page=loadPage('profile'),values=[];
 wx.setTabBarBadge=o=>values.push(o.text);wx.removeTabBarBadge=()=>values.push('');
 let pending=2,latest=null;cloud=async()=>({pending,latest,accountId:'u'});
 const run=async()=>{service.watch(page);await new Promise(r=>setImmediate(r));service.stop(page)};
 await run();pending=0;latest={id:'new',title:'我的投稿'};
 let hits=0;const update=page.setData;page.setData=p=>{if(p.applause)hits++;update(p)};
 await run();await run();
 assert.equal(hits,1);assert.deepEqual(values,['2','','']);
});
test('release business code contains no menu inference routes or model SDK calls',()=>{
 const fs=require('fs');
 for(const dir of [mini,resolve(root,'cloudfunctions/campus')]){
  const walk=d=>{for(const x of fs.readdirSync(d,{withFileTypes:true})){
   if(x.name==='node_modules')continue;
   const path=resolve(d,x.name);
   if(x.isDirectory())walk(path);
   else if(/\.(js|wxml)$/.test(x.name))assert.doesNotMatch(fs.readFileSync(path,'utf8'),/parseMenuPhoto|menuQuota|createModel\(|generateText\(|\.extend\.AI|streamText\(/,path);
  }};
  walk(dir);
 }
});

test('已选窗口上传纯菜单直接提交并展示回执，手动编辑时保持草稿',async()=>{
 const page=loadPage('submit'),sent=[];
 page.setData({kind:'menu',campusId:'jinming',venueId:'beiyuan',venueName:'北苑',floor:'一楼',windowName:'窗口',lockName:'窗口',locked:true,editMenu:false,pasted:'',rows:[{name:'',price:''}],deletedIds:[]});
 wx.chooseMedia=({success})=>success({tempFiles:[{tempFilePath:'x',size:123}]});
 cloud=async q=>{sent.push(q);return q.action==='uploadImage'?{fileID:'ticket'}:{id:'submitted',status:'pending'}};
 await page.pick();
 assert.equal(page.data.receipt,'submitted');
 await page.submit();
 assert.deepEqual(sent.map(q=>q.action),['uploadImage','submit']);
 page.setData({receipt:'',manualMenu:true,rows:[{name:'豆浆',price:'1'}]});
 await page.pick();
 assert.deepEqual(sent.map(q=>q.action),['uploadImage','submit','uploadImage']);
 assert.equal(page.data.rows[0].name,'豆浆');
});
