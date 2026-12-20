const { read, write, list, getCampus, createId } = require('./local');
const { describeDish, yuan } = require('./catalog');
const { food } = require('./venue-types');
const { chinaDay, currentMealType, mealTypes } = require('./records');
const community = require('./community');
const money = (n) => Number.isSafeInteger(n) && n >= 0;
const available = (d, c) => d && d.id && d.campusId === c && !d.archived && food(d.venueKind);
const breakfast = (d) =>
  /早餐|早点|早饭|豆浆|包子|肉包|菜包|花卷|油条|豆腐脑|豆花|胡辣汤|粥|煎饼|烧饼|鸡蛋灌饼|茶叶蛋|水煮蛋|馒头|牛奶|面包|三明治|糊辣汤/.test(
    [d.name, d.windowLabel || d.windowName].join(' ')
  );
function snapshot(d) {
  const {
    id,
    name,
    price,
    portion = '',
    venueId,
    venueName,
    venueKind,
    floor,
    windowName,
    windowId,
    windowLabel,
    campusId,
  } = d;
  return {
    id,
    name,
    price,
    portion,
    venueId,
    venueName,
    venueKind,
    floor,
    windowName,
    windowId,
    windowLabel,
    campusId,
  };
}
function totals(rows, budget) {
  const sum = rows.reduce((a, x) => a + x.price * x.qty, 0),
    count = rows.reduce((a, x) => a + x.qty, 0);
  return {
    sum,
    count,
    amount: yuan(sum),
    left: budget - sum,
    over: !!budget && sum > budget,
    gap: yuan(Math.abs(budget - sum)),
    percent: budget ? Math.min(100, Math.round((sum * 100) / budget)) : 0,
  };
}
function state(c = getCampus().id) {
  const saved = read('plate-' + c, {});
  const rows = Array.isArray(saved.rows)
    ? saved.rows
        .filter(
          (d) => available(d, c) && money(d.price) && Number.isInteger(d.qty) && d.qty > 0 && d.qty <= 20
        )
        .map((d) => ({ ...describeDish(d), subtotal: yuan(d.price * d.qty) }))
    : [];
  const budget = money(saved.budget) ? saved.budget : 1200;
  return { campusId: c, rows, budget, rev: saved.rev || '', ...totals(rows, budget) };
}
function persist(s, rows, budget = s.budget) {
  if (getCampus().id !== s.campusId || state(s.campusId).rev !== s.rev)
    throw Error('餐盘已变化，请重新打开');
  const data = { budget, rows: rows.map((d) => ({ ...snapshot(d), qty: d.qty })), rev: createId() };
  if (!write('plate-' + s.campusId, data)) throw Error('未能保存餐盘');
  return state(s.campusId);
}
function change(s, d, delta, swap = '') {
  if (!available(d, s.campusId) || !money(d.price)) throw Error('请选择本校区已标价的食物');
  const rows = s.rows.filter((x) => x.id !== swap);
  const i = rows.findIndex((x) => x.id === d.id),
    qty = (rows[i]?.qty || 0) + delta;
  if (qty > 20 || (i < 0 && rows.length >= 12)) throw Error('每餐最多 12 种，每种最多 20 份');
  if (i < 0 && qty > 0) rows.push({ ...d, qty });
  else if (i >= 0) rows.splice(i, 1, ...(qty > 0 ? [{ ...d, qty }] : []));
  return persist(s, rows);
}
async function refresh(s, rows = s.rows) {
  if (!rows.length) return s;
  const { items } = await community.call('checkPlate', {
    campusId: s.campusId,
    ids: rows.map((x) => x.id),
  });
  const map = new Map(items.map((x) => [x.id, x]));
  const fresh = rows.map((x) => ({ ...map.get(x.id), qty: x.qty }));
  if (fresh.some((d) => !available(d, s.campusId) || !money(d.price)))
    throw Error('有菜品已下架或缺价，请移除后再试');
  if (
    rows !== s.rows ||
    fresh.some((x, i) => Object.keys(snapshot(x)).some((key) => (x[key] ?? '') !== (rows[i][key] ?? '')))
  )
    return persist(s, fresh);
  if (state().rev !== s.rev || getCampus().id !== s.campusId) throw Error('餐盘已更新，请再确认一次');
  return s;
}
function record(s) {
  const c = getCampus();
  if (!s.rows.length || s.campusId !== c.id || state().rev !== s.rev) throw Error('请核对当前餐盘');
  const meals = list('meals'),
    id = 'plate-' + s.rev;
  if (!meals.some((m) => m.id === id)) {
    const day = chinaDay();
    const m = {
      id,
      campusId: c.id,
      campusName: c.name,
      day,
      type: mealTypes[currentMealType()],
      name: s.rows
        .map((x) => x.name)
        .join('、')
        .slice(0, 48),
      plate: s.rows.map((x) => ({ ...snapshot(x), qty: x.qty })),
      portion: s.count + ' 份',
      cents: s.sum,
    };
    if (!write('meals', [...meals, m])) throw Error('记餐失败');
    require('./log-receipt').mark(day);
  }
  return persist(s, []);
}
function history(d) {
  return d.plate || (d.dishRef ? [d.dishRef] : []);
}
function order(rows, key) {
  const value = (x) =>
    key === 'price'
      ? money(x.price)
        ? x.price
        : Infinity
      : key === 'score'
        ? -(x.score || 0)
        : -(x.updatedAt || 0);
  return [...rows].sort((a, b) => value(a) - value(b) || a.name.localeCompare(b.name));
}
function decorate(d) {
  const day = d.updatedAt ? chinaDay(new Date(d.updatedAt)) : '';
  return {
    ...describeDish(d),
    priced: money(d.price),
    date: day,
    detail: [d.portion, day && day + ' 更新'].filter(Boolean).join(' · '),
  };
}
async function fetchPage(campusId, query = '', after = null, scope = {}) {
  const r = await community.call('dishes', {
    campusId,
    foodOnly: true,
    skipWindowList: true,
    query,
    after,
    ...scope,
  });
  return {
    items: r.items.filter((d) => available(d, campusId) && d.name.includes(query)).map(decorate),
    next: r.next || null,
  };
}
const methods = {
  viewTray() {
    wx.navigateTo({ url: '/pages/tray/index' });
  },
  syncPlate() {
    this.setData({ plate: state() });
  },
  addPlate(e) {
    const d = [this.data.dish, ...(this.data.menu || []), ...(this.data.items || [])].find(
      (x) => x?.id === e.currentTarget.dataset.id
    );
    try {
      const plate = change(state(), d, 1);
      this.setData({ plate, flying: d.id }, () =>
        require('./flow').add(this, d.id, d.photo || '/assets/felt-tray.png')
      );
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light', fail() {} });
      clearTimeout(this.flyTimer);
      this.flyTimer = setTimeout(() => this.setData({ flying: '' }), 460);
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },
  compareDish() {
    wx.navigateTo({ url: '/pages/tray/index?compare=1&q=' + encodeURIComponent(this.data.dish.name) });
  },
};
module.exports = {
  breakfast,
  snapshot,
  money,
  available,
  totals,
  state,
  change,
  persist,
  refresh,
  record,
  fetchPage,
  order,
  history,
  methods,
};
