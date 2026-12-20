// Native WXML/WXSS compiler output + controlled browser layout. No CloudBase connection.
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const { handler, hash } = require('../cloudfunctions/campus/domain');
const { chinaDay } = require('../apps/miniprogram/services/records');
const root = path.resolve(__dirname, '../apps/miniprogram'),
  out = path.resolve(__dirname, '../preview/screens');
const bin =
  process.env.WCC_DIR ||
  'C:/Program Files (x86)/Tencent/微信web开发者工具/resources/app.asar.unpacked/node_modules/wcc-exec';
const config = require('../apps/miniprogram/app.json');
config.pages = [...config.pages,...config.subPackages.flatMap(p=>p.pages.map(n=>p.root+'/'+n))];
const compile = (name, f) =>
  execFileSync(path.join(bin, name + '.exe'), [f], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 4e6,
    windowsHide: true,
  });
function template(name) {
  const f = './pages/' + name + '/index.wxml';
  const ctx = {
    window: {},
    console: {
      log(err) {
        throw err;
      },
    },
  };
  const source = compile('wcc', f);
  vm.runInNewContext(source, ctx);
  const render = ctx.$gwx(f);
  if (!render) throw Error('Missing ' + f);
  return { source, render, css: compile('wcsc', f.replace('.wxml', '.wxss')) };
}
const sheets = Object.fromEntries(
  config.pages.map((f) => {
    const n = f.split('/')[1];
    return [n, template(n)];
  })
);
const appCSS = compile('wcsc', './app.wxss');
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function html(node) {
  if (typeof node !== 'object') return escape(node);
  const a = node.attr || {},
    tag = node.tag;
  const attrs = ['class', 'id', 'style']
    .map((k) => (a[k] ? ' ' + k + '="' + escape(a[k]) + '"' : ''))
    .join('');
  const value = (node.children || []).map(html).join('');
  if (tag === 'wx-image') {
    if (!a.src || !a.src.startsWith('/assets/')) throw Error('Nonlocal image ' + a.src);
    const file = path.join(root, a.src);
    return (
      '<wx-image' +
      attrs +
      '><img style="object-fit:' +
      ({ aspectFit: 'contain', aspectFill: 'cover' }[a.mode] || 'fill') +
      '" src="data:image/' +
      (a.src.endsWith('png') ? 'png' : 'jpeg') +
      ';base64,' +
      fs.readFileSync(file).toString('base64') +
      '"></wx-image>'
    );
  }
  if (tag === 'wx-input' || tag === 'wx-textarea')
    return (
      '<' +
      tag +
      attrs +
      '><span style="color:' +
      (a.value ? 'inherit' : '#838c83') +
      '">' +
      escape(a.value || a.placeholder || '') +
      '</span></' +
      tag +
      '>'
    );
  if (tag === 'virtual') return value;
  return '<' + tag + attrs + '>' + value + '</' + tag + '>';
}
async function run() {
  fs.mkdirSync(out, { recursive: true });
  const db = Object.create(null);
  const store = {
    get: async (c, id) => db[c]?.[id],
    list: async (c, filter, o) =>
      Object.values(db[c] || {})
        .filter(
          (r) =>
            Object.entries(filter).every(([k, v]) => r[k] === v) &&
            (!o.contains || r.search?.includes(o.contains)) &&
            (!o.cursor || (o.descending ? r.id < o.cursor : r.id > o.cursor))
        )
        .slice(0, o.limit),
    put: async (c, id, v) => {
      (db[c] ??= {})[id] = v;
    },
    transaction: async (fn) => fn(store),
    count: async (c, f) => (await store.list(c, f, { limit: 999 })).length,
  };
  let admin = false;
  const api = handler({
    store,
    openId: 'local',
    isAdmin: () => admin,
    media: { urls: () => ({}) },
    moderation: async () => {},
  });
  const campusId = 'jinming',
    venueId = 'beiyuan',
    floor = '一楼',
    venueName = '北苑餐厅';
  const save = (c, d) => store.put(c, d.id, d);
  const account = await api({ action: 'login' });
  await save('accounts', { ...account.account, name: '栗子同学' });
  await save('venues', {
    id: venueId,
    campusId,
    name: venueName,
    kind: '食堂',
    approved: true,
    floors: [floor, '二楼'],
    rating: { count: 28, sum: 241 },
  });
  const rows = [
    '一碗烩面',
    '小锅米线',
    '豫味小炒',
    '4号窗口 · 手工水饺',
    '铁板饭',
    '6号窗口 · 清粥铺',
    '麻辣香锅',
    '老式烧饼',
    '黄焖鸡米饭',
  ];
  const windowId = 'win0';
  for (const [i, name] of rows.entries())
    await save('windows', {
      id: 'win' + i,
      windowName: name,
      venueKind: '食堂',
      venueName,
      campusId,
      venueId,
      floor,
      rating: { count: 10, sum: [91, 85, 89, 84, 74, 0, 80, 82, 0][i] },
      ...(i === 0
        ? {
            activity: {
              title: '午餐加一份青菜',
              body: '点大碗烩面可免费加一份时蔬。',
              startsAt: 1,
              endsAt: Date.now() + 86400000,
            },
          }
        : {}),
    });
  const items = ['牛肉烩面', '三鲜烩面', '羊肉烩面', '番茄鸡蛋面', '凉拌黄瓜', '卤鸡蛋'];
  for (const [i, name] of items.entries())
    await save('dishes', {
      id: 'd' + i,
      windowId,
      campusId,
      venueId,
      venueName,
      windowName: rows[0],
      floor,
      name,
      price: [1200, 1000, 1300, 850, 300, 150][i],
      search: name,
      rating: { sum: 92 - i * 3, count: 10 },
    });
  for (const [i, kind] of ['水果店', '理发店', '便利店'].entries()) {
    const v = {
      id: 'shop' + i,
      name: ['青柚果铺', '树下理发室', '校园小超市'][i],
      floors: ['室外'],
      kind,
      campusId,
      approved: true,
    };
    await save('venues', v);
    await save('windows', {
      id: hash([v.id, '室外', v.name].join('\n')),
      campusId,
      venueId: v.id,
      venueKind: kind,
      venueName: v.name,
      windowName: v.name,
      floor: '室外',
    });
  }
  // Distinct locations, prices and sizes exercise comparison without production data.
  for (const [i, w] of ['win1', 'win2', 'win3'].entries()) {
    const name = '牛肉烩面',
      id = 'same' + i;
    await save('dishes', {
      id,
      windowId: w,
      campusId,
      venueId,
      venueName,
      floor,
      windowName: rows[i + 1],
      name,
      price: [1000, 1400, 1200][i],
      portion: ['小碗', '大碗', '标准份'][i],
      updatedAt: Date.now() - i * 86400000,
      search: name,
    });
  }
  for (const [i,[name,price,w,total,count]] of [
    ['黄焖鸡米饭',1200,8,248,29],['香菇滑鸡饭',1000,8,85,10],['黑椒牛肉饭',1350,4,148,17],
    ['铁板炒饭',900,4,192,24],['鲜肉烧饼',450,7,214,25],['芝麻烧饼',350,7,128,16],
    ['韭菜鸡蛋饺子',900,3,168,19],['牛肉饺子',1200,3,102,12],['红油米线',950,1,190,23],['番茄米线',900,1,34,5]
  ].entries()){
    await save('dishes',{id:'sampledish'+i,windowId:'win'+w,campusId,venueId,venueName,windowName:rows[w],floor,name,price,search:name,rating:{sum:total,count}});
  }
  const meals = Array.from({ length: 6 }, (_, i) => ({
    day: chinaDay(new Date(Date.now() - (5 - i) * 86400000)),
    type: '午餐',
    id: 'm' + i,
    campusName: '金明校区',
    campusId,
    name: items[5 - i],
    dishRef: { ...db.dishes['d' + (5 - i)], windowId: 'win0' },
    protein: 25,
    fat: 18,
    carbs: 82,
    cents: 1200,
  }));
  const storage = { campus: campusId, meals };
  global.getApp = () => ({ globalData: { demo: false } });
  global.wx = {
    getStorageSync: (k) => storage[k.split(':').pop()] ?? '',
    setStorageSync: () => {},
    getMenuButtonBoundingClientRect: () => ({ top: 12, height: 34 }),
    cloud: {
      callFunction: async ({ data }) => ({
        result: await (
          admin
            ? handler({
                store,
                openId: 'local',
                isAdmin: () => true,
                media: { urls: () => ({}) },
                moderation: async () => {},
              })
            : api
        )(data),
      }),
    },
    setNavigationBarTitle() {},
    showToast() {},
  };
  // Local demo only. Build the catalog and detail from identical individual votes.
  const comments = {
    beiyuan: [
      '二楼靠窗的位置挺安静，十二点半以后好找座。',
      '一楼的烩面可以要小碗。',
      '从宿舍过来走东门近。',
    ],
    win0: ['辣油单放，自己加刚刚好。', '小碗也能加青菜。'],
    d0: ['面很筋道，汤稍微有点咸。'],
  };
  for (const [kind, collection] of [
    ['venue', 'venues'],
    ['window', 'windows'],
    ['dish', 'dishes'],
  ]) {
    for (const target of Object.values(db[collection])) {
      if (!target.rating?.sum) {
        delete target.rating;
        continue;
      }
      const { count, sum } = target.rating;
      const targetId = target.id,
        aggregateId = hash(kind + '\n' + targetId);
      const votes = Array.from(
        { length: count },
        (_, i) => Math.floor(sum / count) + (i < sum % count ? 1 : 0)
      );
      target.rating = {
        count: votes.length,
        sum: votes.reduce((a, b) => a + b, 0),
      };
      await save('ratingStats', {
        id: aggregateId,
        kind,
        targetId,
        campusId,
        name: target.name || target.windowName,
        location: [target.venueName, target.floor, kind === 'dish' ? target.windowName : '']
          .filter(Boolean)
          .join(' · '),
        ...target.rating,
      });
      for (const [i, score] of votes.entries()) {
        await save('ratings', {
          id: hash(aggregateId + '/sample/' + i),
          aggregateId,
          score,
          ...(i===0&&comments[targetId]?.[i]?{anonymous:false,authorName:'小麦'}:{}),
          comment: comments[targetId]?.[i] || '',
          updatedAt: Date.now() - 86400000 * (i + 1),
        });
      }
      const detail = await api({ action: 'ratingDetail', kind, id: targetId });
      if (detail.count !== count || detail.reviews?.length !== (comments[targetId]?.length || 0))
        throw Error('Inconsistent demo rating: ' + targetId);
    }
  }
  const barber = hash(['shop1', '室外', '树下理发室'].join('\n'));
  for (const [i, name] of ['学生剪发', '洗剪吹', '刘海修剪'].entries())
    await save('dishes', {
      id: 'srv' + i,
      windowId: barber,
      windowName: '树下理发室',
      venueId: 'shop1',
      venueName: '树下理发室',
      venueKind: '理发店',
      campusId,
      floor: '室外',
      name,
      price: [1800, 2500, 800][i],
      search: name,
    });
  await save('ranking', { id: 'peer', campusId, name: '河友 A001', count: 8 });
  await save('submissions', {
    id: 'sample',
    kind: 'menu',
    owner: account.account.id,
    location: '北苑餐厅 · 一楼',
    title: '一碗烩面',
    status: 'pending',
    createdAt: Date.now(),
    campusId,
    rows: [],
  });
  await save('submissions', {
    id: 'example',
    kind: 'menu',
    owner: hash('local'),
    location: '北苑餐厅 · 一楼',
    title: '一碗烩面',
    status: 'approved',
    createdAt: Date.now() - 86400000,
    reviewedAt: Date.now(),
    campusId,
    venueId,
    windowName: rows[0],
    floor,
    publishedWindow: windowId,
    rows: [
      { name: '卤鸡蛋', price: 150, priceLabel: '¥1.50' },
      { name: '凉拌黄瓜', price: 300, priceLabel: '¥3' },
    ],
  });
  await save('revisions', {
    id: 'rev1',
    submissionId: 'example',
    old: null,
    next: { name: '卤鸡蛋', price: 150 },
  });
  await save('revisions', {
    id: 'rev2',
    submissionId: 'example',
    old: { name: '凉拌黄瓜', price: 350 },
    next: { name: '凉拌黄瓜', price: 300 },
  });
  await require('./offline.cjs')({
    root,
    sheets,
    appCSS,
    api,
    config,
    campusId,
    meals,
    db,
  });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await browser.newPage({ deviceScaleFactor: 2 });
    await tab.route('**/*', (r) => r.abort());
    for (const [name, args = {}, label = name] of [
      ['canteen'],
      ['schools'],['schools',{},'campuses'],['schools',{},'newschool'],['canteen', {}, 'life'],
      ['canteen', {}, 'nightlife'],
      ['canteen', {}, 'dusk'],
      ['menu', { id: venueId }],
      ['dish', { kind: 'venue', id: venueId }, 'venue'],
      ['dish', { kind: 'window', id: windowId }, 'window'],
      ['dish', { id: 'd0' }],
      ['diary'],
      ['contribute'],
      ['workshop', { area: 'menu', venue: venueId }, 'workshop'],
      ['workshop', { area: 'window', venue: venueId, id: windowId }, 'succession'],
      ['workshop', { area: 'place', venue: venueId }, 'places'],
      ['workshop', { area: 'place', venue: venueId }, 'rename'],
      ['dish', { kind:'venue', id:venueId }, 'replies'],
      [
        'submit',
        {
          kind: 'menu',
          edit: '1',
          venue: venueId,
          campus: campusId,
          window: rows[0],
          floor,
          locked: windowId,
        },
        'menuedit',
      ],
      ['dish', { kind: 'venue', id: venueId }, 'identity'],
      ['profile'],
      ['profile', {}, 'stamps'],
      ['dish', { kind: 'window', id: windowId }, 'score'],
      ['settings'],
      ['submit', { kind: 'merchant' }, 'merchant'],
      ['scanmeal'],
      ['scanmeal', {}, 'portion'],
      ['submit', { kind: 'menu' }, 'paste'],
      ['canteen', {}, 'search'],
      ['canteen', {}, 'ticket'],
      ['foodrank'],
      ['ranking'],
      ['meal'],
      ['recommend'],
      ['submissions', { queue: '1' }, 'admin'],
      ['submit', { kind: 'menu' }, 'editor'],
      ['dish', { kind: 'window', id: barber }, 'barber'],
      ['submit', { kind: 'activity', venue: venueId, floor, window: rows[0] }, 'activity'],
      ['dish', {kind:'window',id:windowId},'staffview'],
      ['tray', { compare: '1', q: '牛肉烩面' }, 'compare'],
      ['tray'],
      ['mates'],
      ['mates', {}, 'paired'],
      ['atlas'],
      ['atlas',{},'flavours'],
      ['submit',{kind:'window',venue:venueId,floor},'newcounter'],
      ['submit',{kind:'window',venue:venueId,floor},'addwindow'],
      ['atlas', { mode: 'map' }, 'map'],
      ['submissions', { id: 'example' }, 'impact'],
      ['canteen', {}, 'empty'],
    ]) {
      admin = name === 'settings' || label === 'admin';
      require('../apps/miniprogram/services/community').invalidate();
      if (label === 'empty') storage.campus = 'minglun';
      if (label === 'activity')
        await save('accounts', {
          ...account.account,
          name: '店员',
          approvedMerchant: true,
          venueId,
          venueName,
          floor,
          campusId,
          windowName: rows[0],
        });
      let page;
      global.Page = (opt) => {
        page = {
          ...opt,
          data: structuredClone(opt.data || {}),
          setData(data, cb) {
            for (const [name,value] of Object.entries(data)) {
              const keys=name.replace(/\[(\d+)\]/g,'.$1').split('.');
              const last=keys.pop();
              const dest=keys.reduce((o,k)=>o[k]??(o[k]={}),this.data);
              dest[last]=value;
            }
            cb?.();
          },
        };
      };
      const mod = require.resolve(path.join(root, 'pages', name, 'index.js'));
      delete require.cache[mod];
      require(mod);
      await page.onLoad?.(args);
      await page.onShow?.();
      if(label==='campuses')await page.openSchool({currentTarget:{dataset:{school:'河南大学'}}});
      if(label==='newschool')page.setData({mode:'apply'});
      if (label === 'tray') {
        const plate = require('../apps/miniprogram/services/plate');
        storage['plate-jinming'] = {
          rows: ['d3', 'd4'].map((id) => ({ ...plate.snapshot(db.dishes[id]), qty: 1 })),
          budget: 1200,
        };
        page.update(plate.state());
        delete storage['plate-jinming'];
      }
      if (label === 'mates' && page.data.items.length)
        page.select({ currentTarget: { dataset: { i: 0 } } });
      if (label === 'paired') {
        const ids = page.data.items.map((d) => d.id);
        const r = await api({ action: 'startPair', ids, likes: ids.slice(0, 2), campusId, budget: 1200 });
        const other = handler({
          store,
          openId: 'local2',
          isAdmin: () => false,
          media: { urls: () => ({}) },
          moderation: async () => {},
        });
        await other({ action: 'login' });
        await other({ action: 'acceptPair', invite: r.invite, likes: ids.slice(0, 3) });
        page.invite = r.invite;
        await page.refresh();
      }
      if(label==='addwindow')page.openNumbers();
      if(page.data.waitingGrid)page.showGrid(page.request);
      if (label === 'impact') await page.impact('example');
      if (label === 'stamps') page.toggleStamps();
      if (label === 'dusk') page.toggleSky();
      if (label === 'rename') page.rename({currentTarget:{dataset:{field:'venue'}}});
      if (label === 'replies') {
        const first=page.data.rating.reviews[0];
        page.reply({currentTarget:{dataset:{id:first.id}}});
        page.typeReply({detail:{value:'二楼靠窗的位置也不错。'}});
        await page.sendReply();
        if(!page.data.rating.reviews[0].replies?.length)throw Error('Reply preview did not save: '+page.data.replyError);
      }
      if(label==='staffview' && (!page.data.rating.canRate || !page.data.rating.merchantLabel)) throw Error('Missing merchant byline');
      if (label === 'score') page.setScore(8);
      if (label === 'identity') {
        page.setScore(9);
        await page.toggleAuthor();
        page.setData({ comment: '今天的面很好吃。' });
      }
      if (label === 'succession') {
        page.change();
        page.type({ currentTarget: { dataset: { op: 'move' } } });
        page.setData({ toFloor: '二楼' });
      }
      if (label === 'portion') {
        page.quickFood({ currentTarget: { dataset: { index: 0 } } });
        page.portion({ currentTarget: { dataset: { i: 0, grams: 150 } } });
      }
      if (label === 'editor') {
        page.setData({
          rows: items.map((name, i) => ({
            id: 'd' + i,
            name,
            price: String(db.dishes['d' + i].price / 100),
          })),
        });
        page.openEditor();
      }
      if (label === 'ticket') {
        await page.shuffle();
        if (!page.data.pick) throw Error('No pick');
      }
      if (label === 'nightlife') page.toggleSky();
      if (label === 'life' || label === 'nightlife')
        page.switchSection({ currentTarget: { dataset: { section: 'life' } } });
      if (label === 'search') {
        page.search({ detail: { value: '面' } });
        await page.confirm();
      }
      if (page.data.error || page.data.directoryError || page.data.rateError)
        throw Error(name + ' ' + (page.data.error || page.data.directoryError || page.data.rateError));
      const { render, css } = sheets[name];
      const tree = html(render(page.data, {}));
      if (!tree.includes('wx-view') || tree.includes('undefined'))
        throw Error('Invalid bindings: ' + label);
      if (label === 'barber' && (!tree.includes('学生剪发') || tree.includes('记一餐')))
        throw Error('Shop browsing');
      const selected = config.tabBar.list.findIndex((t) => t.pagePath === 'pages/' + name + '/index');
      const bar =
        selected < 0
          ? ''
          : '<footer>' +
            config.tabBar.list
              .map(
                (t, i) =>
                  '<div style="color:' +
                  (i === selected ? config.tabBar.selectedColor : config.tabBar.color) +
                  '">' +
                  html({
                    tag: 'wx-image',
                    attr: {
                      src: '/' + (i === selected ? t.selectedIconPath : t.iconPath),
                    },
                  }) +
                  t.text +
                  '</div>'
              )
              .join('') +
            '</footer>';
      const style = (
        'body{margin:0}wx-view,wx-page,wx-scroll-view,wx-form,wx-picker,wx-textarea,wx-label{display:block}wx-input{display:flex;align-items:center;white-space:nowrap;overflow:hidden}wx-scroll-view{overflow:auto}wx-image{display:inline-block;overflow:hidden}img{width:100%;height:100%;display:block}.curtain{bottom:54px!important}footer{background:white;position:fixed;bottom:0;left:0;right:0;display:flex;height:54px;border-top:1px solid #edece7;align-items:center;font:11px system-ui;color:#68786e;z-index:100}footer div{width:25%;display:flex;align-items:center;flex-direction:column;gap:1px;cursor:pointer}footer wx-image{width:25px;height:25px}aside{position:fixed;top:0;right:0;color:#64512b;background:#fff1cd;padding:2px 6px;font:11px Microsoft YaHei;z-index:99}' +
        appCSS +
        css
      )
        .replaceAll('%%HERESUFFIX%%', '')
        .replace(/%%\?([\d.]+)rpx\?%%/g, (_, n) => Number(n) / 7.5 + 'vw');
      await tab.setContent(
        '<!doctype html><meta charset="utf-8"><style>' +
          style +
          '</style>' +
          tree +
          bar +
          '<aside>本地示例 · 非真实数据</aside>'
      );
      for (const width of [320, 430, 390]) {
        await tab.setViewportSize({ width, height: 844 });
        const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        const broken=await tab.evaluate(()=>{
          const track=document.querySelector('.score-pills');
          if (!track)return false;
          const box=track.getBoundingClientRect();
          const buttons=Array.from(track.querySelectorAll('wx-button'));
          return buttons.length!==10 || buttons.some((btn,i)=>{
            const b=btn.getBoundingClientRect();
            return b.bottom>box.bottom+1 || Math.abs((b.left+b.right)/2 - box.left - box.width*(i+.5)/10)>1;
          });
        });
        if(broken) throw Error('Rating positions mismatch '+label+' '+width);
        if (overflow > 1) throw Error(label + ' overflow ' + width + ' / ' + overflow);
      }
      await tab.evaluate(async () => {
        await Promise.all(
          document.getAnimations().map((a) => {
            if (a.effect.getTiming().iterations !== Infinity) a.finish();
            else {a.pause();a.currentTime=0;}
          })
        );
        if ([...document.images].some((i) => !i.naturalWidth)) throw Error('Missing image');
      });
      if(label==='flavours') await tab.evaluate(()=>document.querySelector('.flavours')?.scrollIntoView());
      if(label==='score'||label==='staffview'){
        await tab.evaluate(()=>{
          const reviews=document.getElementById('reviews');
          if(!reviews) throw Error('Missing reviews');
          reviews.scrollIntoView({block:'center',behavior:'instant'});
        });
      }
      await tab.screenshot({
        path: path.join(out, label + '.png'),
        scale: 'device',
      });
      if(label==='profile'){
        await tab.evaluate(()=>document.getElementById('contact-author').scrollIntoView({block:'center',behavior:'instant'}));
        await tab.screenshot({path:path.join(out,'contact-author.png'),scale:'device'});
      }
      console.log('rendered', label);
    }
    const all = [
      'canteen',
      'menu',
      'identity',
      'foodrank',
      'diary',
      'contribute',
      'merchant',
      'rename',
    ];
    const shots = all.map(
      (name) =>
        '<img width="320" height="693" src="data:image/png;base64,' +
        fs.readFileSync(path.join(out, name + '.png')).toString('base64') +
        '"/>'
    );
    await tab.setViewportSize({ width: 1360, height: 1434 });
    await tab.setContent(
      '<style>body{margin:0;background:#e9edf4;padding:16px;display:grid;grid-template-columns:repeat(4,320px);gap:16px}img{border-radius:10px;box-shadow:0 1px 6px #344b3612}</style>' +
        shots.join('')
    );
    await tab.screenshot({
      path: path.join(out, 'overview.png'),
      scale: 'css',
    });
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
