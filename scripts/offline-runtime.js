// Browser bridge for viewing the compiled WXML offline. Never packaged with the app.
const $ = (s) => document.querySelector(s),
  root = $('#root'),
  cache = {},
  historyStack = [];
let current, toast, pending, swipe;
// Move the demo week with the local date so the current diary stays usable.
const baseDay = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
const memory = {
  campus: fixture.campusId,
  meals: fixture.meals.map((m, i, all) => ({
    ...m,
    day: new Date(Date.parse(baseDay + 'T00:00:00Z') - (all.length - i - 1) * 86400000)
      .toISOString()
      .slice(0, 10),
  })),
};
for (const w of fixture.windows) if (w.activity) w.activity.endsAt = Date.now() + 86400000;
const getApp = () => ({ globalData: { demo: false } });
const stub = '此操作需要微信环境，离线体验不会提交数据';
function info(title) {
  $('output').textContent = title;
  clearTimeout(toast);
  toast = setTimeout(() => ($('output').textContent = ''), 1900);
}
function choices(items, fn, title = '', input = null) {
  const d = $('dialog');
  d.replaceChildren();
  if (title) d.append(title);
  if (input) d.append(input);
  [...items, '取消'].forEach((v, i) => {
    let b = document.createElement('button');
    b.textContent = v;
    b.onclick = () => {
      d.close();
      if (i < items.length) fn(i);
    };
    d.append(b);
  });
  d.showModal();
}
function local(p) {
  const rows = fixture.dishes,
    find = (list) => list.find((d) => d.id === p.id),
    matches = (d) =>
      (!p.campusId || d.campusId === p.campusId) &&
      (!p.venueId || p.venueId === d.venueId) &&
      (!p.floor || p.floor === d.floor) &&
      (!p.window || p.window === d.windowName) &&
      (!p.query || [d.name, d.windowName, d.venueName].join('').includes(p.query)) &&
      (!p.minScore || d.score >= p.minScore) &&
      (!p.activityOnly || d.activity) &&
      (!p.price ||
        (p.price === 'under8'
          ? d.price < 800
          : p.price === '8to15'
            ? d.price >= 800 && d.price <= 1500
            : d.price > 1500));
  if(p.scopeCampus && p.scopeCampus!==fixture.campusId){
    if(p.action==='myActivity') return {count:0,items:[]};
    if(p.action==='ranking')return [];
    if(p.action==='history')return {items:[]};
    if(['windowInfo','dish','venueInfo','rate','publishReviewV2','ratingDetail','replyReview','impact'].includes(p.action))return {error:'请切换到对应校区'};
  }
  switch (p.action) {
    case 'campusSearch':{
 const items=[['jinming','金明校区','开封'],['minglun','明伦校区','开封'],['longzihu','龙子湖校区','郑州']].map(([id,name,city])=>({id,name,city,school:'河南大学',schoolId:'henu'}));
 return {items:items.filter(x=>(x.school+x.name+x.city).includes(p.query||''))};
}
case 'campusRequests':return {items:memory.applications||[]};
case 'submitCampus':memory.applications=[{...p,id:'demo',status:'pending'}];return {ok:true};
case 'checkPlate':
      return { items: rows.filter((d) => p.ids.includes(d.id) && d.campusId === p.campusId) };
    case 'history':
      return {
        items: fixture.history.items.filter(
          (x) => (!p.status || p.status === 'all' || x.status === p.status) && (!p.id || p.id === x.id),
        ),
      };
    case 'impact':
      return fixture.impact;
    case 'startPair': {
      const r = (fixture.pair = { ...p, invite: 'demo' + Date.now(), expires: Date.now() + 7200000 });
      return { status: 'waiting', invite: r.invite, expires: r.expires, campusId: r.campusId };
    }
    case 'cancelPair':
      fixture.pair = null;
      return { status: 'closed' };
    case 'readPair':
    case 'acceptPair': {
      const r = fixture.pair;
      if (!r || r.invite !== p.invite) return { error: '邀请已结束' };
      const host = !current.previewFriend;
      if (p.action === 'acceptPair' && !host) r.match = p.likes.filter((id) => r.likes.includes(id));
      return {
        status: r.match ? 'result' : host ? 'waiting' : 'choose',
        host,
        budget: r.budget,
        expires: r.expires,
        campusId: r.campusId,
        items: rows.filter((d) => (r.match || r.ids).includes(d.id)),
      };
    }
    case 'venues':
      return fixture.venues.filter(matches);
    case 'account':
    case 'login':
      return fixture.account;
    case 'myActivity': {
      let items = Object.entries(fixture.ratings)
        .filter(([, d]) => d.myScore)
        .flatMap(([id, r]) => r.log || [{
          id,
          targetId: id,
          kind: r.kind,
          name: [...rows, ...fixture.windows, ...fixture.venues].find((x) => x.id === id)?.name,
          score: r.myScore,
          comment: r.myComment,
        }]).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
      return { items, count: items.length };
    }
    case 'ranking':
      return fixture.ranking;
    case 'ratingDetail':
      return {...(fixture.ratings[p.id] || { enabled: true, reviews: [] }),viewerName:fixture.account.account?.name||''};
    case 'replyReview': {
      const review = fixture.ratings[p.id]?.reviews.find((x) => x.id === p.reviewId);
      if (!review || review.comment !== p.expectedComment) return { error: '原评价已变化' };
      const replies = review.replies || [];
      if (!p.comment?.trim() || p.comment.length > 160 || replies.length >= 20)
        return { error: '暂时无法回复' };
      if (replies.some((r) => r.comment === p.comment)) return { error: '已经回复过这句话' };
      review.replies = replies.concat({
        id: 'sample-reply-' + replies.length,
        author: '匿名同学',
        date: baseDay,
        comment: p.comment,
      });
      return { replies: review.replies };
    }
    case 'publishReviewV2':
    case 'rate': {
      let r = fixture.ratings[p.id];
      if (!r) return { error: stub };
      const target = [...rows, ...fixture.windows, ...fixture.venues].find((x) => x.id === p.id);
      r.demoSum ??= (r.score || 0) * (r.count || 0);
      r.demoSum += Number(p.score) - (r.myScore || 0);
      r.count = (r.count || 0) + (r.myScore ? 0 : 1);
      r.score = sampleCharts.visible({ count: r.count, sum: r.demoSum }, p.kind).score;
      if (target) Object.assign(target, { count: r.count, score: r.score });
      const reviewId='local-review-'+Date.now()+'-'+r.reviews.length;
      if (p.comment?.trim())
        r.reviews.unshift({
          id:reviewId,score:p.score,
          avatar:p.anonymous===false?fixture.account.account.avatar||'':'',
          author: p.anonymous === false ? fixture.account.account.name : '',
          date: baseDay+' '+new Date().toTimeString().slice(0,5),
          comment: p.comment,
        });
      r.log ||= [];
      r.log.unshift({id:reviewId,targetId:p.id,kind:p.kind,name:target?.name,score:p.score,comment:p.comment,updatedAt:Date.now()});
      r.kind = p.kind;
      r.myScore = p.score;
      r.myComment = p.comment;
      r.myAnonymous = p.anonymous !== false || !p.comment?.trim();
      r.myAuthor = r.myAnonymous ? '' : fixture.account.account.name;
      return {ok:true,reviewId,score:p.score,anonymous:r.myAnonymous};
    }
    case 'foodRanking': {
      if (p.campusId !== fixture.campusId) return { items: [] };
      const records = (p.kind === 'dish' ? rows : fixture.windows)
        .filter((r) => r.venueKind !== '理发店' && r.venueKind !== '便利店')
        .map((r) => {
          const summary = fixture.ratings[r.id];
          return {
            ...r,
            targetId: r.id,
            count: summary?.count || 0,
            sum: summary?.demoSum || 0,
            location:
              r.location ||
              [r.venueName, r.floor, p.kind === 'dish' ? r.windowName : ''].filter(Boolean).join(' · '),
          };
        });
      return sampleCharts.charts(records, p.kind);
    }
    case 'windowInfo':
      return { window: find(fixture.windows) };
    case 'venueInfo':
      return { venue: find(fixture.venues) };
    case 'dish':
      return { dish: find(rows) };
    case 'homeSettings':
      return { keywords: [], ratingsEnabled: true };
    case 'activities':
    case 'myPlans':
      return { items: [] };
    case 'random': {
      const pool = rows.filter(
        (d) =>
          matches(d) && (!d.venueKind || d.venueKind === '食堂') && (!p.maxPrice || d.price <= p.maxPrice),
      );
      const unused = pool.filter((d) => !p.exclude.includes(d.id));
      return { dish: unused[0] || pool[0] };
    }
    case 'dishes':
    case 'windowCatalog':
    case 'searchWindows': {
      const all = p.action === 'dishes' ? rows : fixture.windows;
      const categories = {
        米饭: /饭/,
        面食: /面|线|饼|饺/,
        小吃: /饼|饺/,
        蔬菜: /瓜|青菜/,
        肉蛋鱼: /鸡|肉|蛋/,
        水果: /水果/,
      };
      const filtered = all.filter(
        (x) =>
          matches(x) &&
          (!p.foodOnly || !['理发店', '便利店', '其他生活服务'].includes(x.venueKind)) &&
          (!p.category || p.category === '全部' || categories[p.category]?.test(x.name)),
      );
      return {
        items: filtered,
        windows: fixture.windows
          .filter((w) => w.venueId === p.venueId && (!p.floor || w.floor === p.floor))
          .map((w) => w.windowName),
      };
    }
    default:
      return { error: stub };
  }
}
const wx = {
  getStorageSync: (k) => structuredClone(memory[k.split(':').pop()] ?? ''),
  setStorageSync: (k, v) => (memory[k.split(':').pop()] = structuredClone(v)),
  cloud: {
    callFunction: async ({ data }) => ({
      result: structuredClone(local(data)),
    }),
  },
  getMenuButtonBoundingClientRect: () => ({ top: 18, height: 34 }),
  setNavigationBarTitle() {},
  getSystemInfoSync: () => ({ platform: 'browser' }),
  navigateTo: ({ url }) => openPath(url),
  switchTab: ({ url }) => openPath(url, 'tab'),
  redirectTo: ({ url }) => openPath(url, 'replace'),
  navigateBack: () => back(),
  pageScrollTo: ({ selector, scrollTop }) =>
    selector ? $(selector)?.scrollIntoView({ behavior: 'smooth' }) : scrollTo(0, scrollTop || 0),
  showActionSheet: ({ itemList, success }) => choices(itemList, (i) => success({ tapIndex: i })),
  showToast: ({ title }) => info(title),
  showModal: ({ title, content, success, editable, placeholderText, confirmText }) => {
    const input = editable ? document.createElement('input') : null;
    if (input) {
      input.placeholder = placeholderText || '';
      input.value = content || '';
      input.setAttribute('aria-label', title);
      input.style.cssText =
        'display:block;width:100%;margin:14px 0 10px;padding:12px;background:#f2f5fa;border:none;border-radius:10px;font-size:16px;color:#162440;box-sizing:border-box';
    }
    choices(
      [confirmText || '确定'],
      () => success?.({ confirm: true, content: input?.value }),
      input ? title : title + ' ' + (content || ''),
      input,
    );
  },
  showLoading() {},
  hideLoading() {},
  chooseMedia: ({ fail }) => {
    info(stub);
    fail({ errMsg: 'cancel' });
  },
};
function use(file, from = '/index') {
  const key = new URL(file, 'https://offline.invalid' + from).pathname;
  if (cache[key]) return cache[key].exports;
  const mod = { exports: {} };
  cache[key] = mod;
  modules[key]((p) => use(p, key), mod, mod.exports);
  return mod.exports;
}
function Page(spec) {
  pending = spec;
}
function make(v) {
  if (typeof v !== 'object') return document.createTextNode(String(v));
  if (v.tag === 'virtual') {
    const f = document.createDocumentFragment();
    for (const child of v.children || []) f.append(make(child));
    return f;
  }
  const el = document.createElement(v.tag),
    a = v.attr || {};
  el.a = a;
  for (const [k, val] of Object.entries(a)) {
    if (
      val == null ||
      val === false ||
      typeof val === 'object' ||
      !/^(bind|catch|data-|class$|id$|disabled$|style$)/.test(k)
    )
      continue;
    el.setAttribute(k, String(val));
  }
  if (v.tag === 'wx-image') {
    const img = document.createElement('img');
    if (a.src?.startsWith('/assets/')) img.src = '../../apps/miniprogram' + a.src + '?v=' + previewBuild;
    img.style.objectFit = { aspectFill: 'cover', aspectFit: 'contain' }[a.mode] || 'fill';
    el.append(img);
  } else if (v.tag === 'wx-input' || v.tag === 'wx-textarea') {
    const input = document.createElement(v.tag === 'wx-input' ? 'input' : 'textarea');
    input.placeholder = a.placeholder || '';
    input.value = a.value ?? '';
    input.maxLength = Number(a.maxlength) || 1000;
    el.append(input);
  } else for (const child of v.children || []) el.append(make(child));
  return el;
}
function patch(a, b) {
  if (a.nodeName !== b.nodeName) {
    a.replaceWith(b);
    return;
  }
  if (a.nodeType === 3) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  a.a = b.a;
  for (const k of a.getAttributeNames()) if (!b.hasAttribute(k)) a.removeAttribute(k);
  for (const k of b.getAttributeNames())
    if (a.getAttribute(k) !== b.getAttribute(k)) a.setAttribute(k, b.getAttribute(k));
  if (a.matches('input,textarea') && a.value !== b.value) a.value = b.value;
  const children = [...b.childNodes];
  while (a.childNodes.length > children.length) a.lastChild.remove();
  children.forEach((n, i) => (a.childNodes[i] ? patch(a.childNodes[i], n) : a.append(n)));
}
function paint(pg) {
  if (current !== pg) return;
  const n = make(templates[pg.name](pg.data, {}));
  if (root.firstChild) patch(root.firstChild, n);
  else root.append(n);
}
function shell(pg) {
  current = pg;
  const tab = tabs.some((t) => t.pagePath.split('/')[1] === pg.name);
  $('#sheet').textContent = appCSS + sheets[pg.name];
  root.replaceChildren();
  root.className = tab ? 'tab' : '';
  $('aside').className = tab ? 'tab' : '';
  const footer = $('footer');
  footer.replaceChildren();
  if (tab)
    tabs.forEach((t, i) => {
      const on = t.pagePath.split('/')[1] === pg.name;
      const item = document.createElement('div');
      item.dataset.tab = i;
      item.style.color = on ? '#101418' : '';
      item.append(
        make({
          tag: 'wx-image',
          attr: { src: '/' + (on ? t.selectedIconPath : t.iconPath) },
        }),
        t.text,
      );
      item.onclick = () =>
        on ? scrollTo({ top: 0, behavior: 'smooth' }) : openPath('/' + t.pagePath, 'tab');
      footer.append(item);
    });
  void root.offsetWidth;
  if (!['menu', 'canteen', 'dish'].includes(pg.name)) root.classList.add('enter');
  scrollTo(0, 0);
}
async function openPath(url, mode = 'push') {
  const parsed = new URL(url, 'https://offline.invalid'),
    key = parsed.pathname,
    name = key.split('/')[2];
  if (!templates[name]) return info(stub);
  if (current && mode === 'push') {
    current.onHide?.();
    current.pos = scrollY;
    current.panel = $('.menu-scroll')?.scrollTop || 0;
    historyStack.push(current);
  } else {
    current?.onUnload?.();
    if (mode === 'tab') while (historyStack.length) historyStack.pop().onUnload?.();
  }
  delete cache[key];
  use(key);
  const pg = {
    ...pending,
    previewFriend: url.includes('friend=1'),
    name,
    setData(data, cb) {
      for (const [path, val] of Object.entries(data)) {
        let parts = path.replace(/\[(\d+)\]/g, '.$1').split('.'),
          last = parts.pop();
        const container = parts.reduce((o, k) => o[k] ?? (o[k] = {}), this.data);
        container[last] = val;
      }
      if (!this.scheduled) {
        this.scheduled = true;
        queueMicrotask(() => {
          this.scheduled = false;
          paint(this);
        });
      }
      if (cb) queueMicrotask(cb);
    },
    createSelectorQuery() {
      let selector, fn;
      return {
        select(s) {
          selector = s;
          return this;
        },
        boundingClientRect(f) {
          fn = f;
          return this;
        },
        exec() {
          fn($(selector)?.getBoundingClientRect());
        },
      };
    },
  };
  shell(pg);
  await pg.onLoad?.(Object.fromEntries(parsed.searchParams));
  if (pg === current) {
    await pg.onShow?.();
    paint(pg);
  }
}
async function back() {
  if (!historyStack.length) return openPath('/pages/canteen/index', 'tab');
  current.onUnload?.();
  const pg = historyStack.pop();
  shell(pg);
  paint(pg);
  // The native stack keeps the parent mounted. Finish only recreated one-shot entries in the web simulator.
  for (const a of root.getAnimations({subtree:true})) if (a.effect.getTiming().iterations!==Infinity) a.finish();
  scrollTo(0, pg.pos);
  if ($('.menu-scroll')) $('.menu-scroll').scrollTop = pg.panel;
  await pg.onShow?.();
}
$('#back').onclick = back;
function fire(el, name, detail = {}, extra = {}) {
  if (!name || !current[name]) return;
  return current[name]({
    currentTarget: { dataset: el.dataset },
    detail,
    ...extra,
  });
}
root.addEventListener('input', (e) => {
  let el = e.target.parentNode;
  fire(el, el.a?.bindinput, { value: e.target.value });
});
root.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    let el = e.target.parentNode;
    fire(el, el.a?.bindconfirm, { value: e.target.value });
  }
});
root.addEventListener('click', (e) => {
  if (swipe?.cancel && e.detail > 0) return;
  let el = e.target.closest('[bindtap],[catchtap],wx-button,wx-picker');
  if (!el || el.hasAttribute('disabled')) return;
  const a = el.a || {};
  if (a.openType === 'share' && current.name === 'mates') {
    const link = current.onShareAppMessage({ from: 'button' });
    return choices(['本地模拟好友加入'], () => openPath(link.path + '&friend=1'));
  }
  if (a.formType === 'submit') {
    let f = el.closest('wx-form');
    return fire(f, f.a.bindsubmit);
  }
  if (el.matches('wx-picker')) {
    if (Array.isArray(a.range))
      return choices(
        a.range.map((x) => (a.rangeKey ? x[a.rangeKey] : x)),
        (i) => fire(el, a.bindchange, { value: i }),
      );
    if (a.mode === 'date') {
      const v = prompt('输入日期 YYYY-MM-DD', a.value);
      if (v && /^\d{4}-\d\d-\d\d$/.test(v) && v <= a.end && v >= a.start)
        fire(el, a.bindchange, { value: v });
      return;
    }
  }
  if (a.bindtap || a.catchtap) fire(el, a.bindtap || a.catchtap);
  else info(stub);
});
root.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[bindtouchstart]');
  swipe = { x: e.clientX, y: e.clientY, el };
  if (el) {
    fire(el, el.a.bindtouchstart, {}, { touches: [e] });
    if (el.matches('.score-pills,.ticket')) el.setPointerCapture(e.pointerId);
  }
});
root.addEventListener('pointermove', (e) => {
  if (swipe?.el && e.buttons) {
    const el = swipe.el;
    fire(el, el.a.catchtouchmove || el.a.bindtouchmove, {}, { touches: [e] });
  }
});
root.addEventListener('pointerup', (e) => {
  if (!swipe?.el) return;
  const el = swipe.el;
  swipe.cancel = Math.abs(swipe.x - e.clientX) > 12 || Math.abs(swipe.y - e.clientY) > 12;
  fire(el, el.a.bindtouchend, {}, { changedTouches: [e] });
});
root.addEventListener('pointercancel', () => {
  if (swipe?.el) fire(swipe.el, swipe.el.a.bindtouchcancel);
  swipe = null;
});
window.onunhandledrejection = (e) => {
  console.error(e.reason);
  info(stub);
};
openPath('/pages/canteen/index', 'tab');
// Desktop preview: wheel over a horizontal shelf. Keep native touch and trackpad gestures.
root.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const shelf = event.target.closest('.board-scroll');
  if (!shelf || shelf.scrollWidth <= shelf.clientWidth) return;
  const before = shelf.scrollLeft;
  shelf.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 18 : 1);
  if (before !== shelf.scrollLeft) event.preventDefault();
}, { passive: false });
