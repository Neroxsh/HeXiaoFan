const core = require('../../services/plate');
const { getCampus, list, write, createId } = require('../../services/local');
const { yuan } = require('../../services/catalog');
Page({
  ...require('../../services/glide'),
  turnPage(direction) {
    if (direction > 0 !== this.data.compare)
      return this.mode({ currentTarget: { dataset: { tab: direction > 0 ? 'compare' : 'tray' } } });
  },
  data: {
    campus: {},
    s: { rows: [] },
    choices: [],
    budgets: [8, 12, 15, 20, 0],
    sort: 'price',
    segments: [
      { id: 'price', name: '价格低' },
      { id: 'score', name: '评分高' },
      { id: 'date', name: '最近更新' },
    ],
    compare: false,
    query: '',
    busy: false,
    error: '',
    swap: '',
    floorOnly: false,
    saved: [],
    custom: '',
    expanded: false,
  },
  onLoad(o = {}) {
    this.pool = [];
    this.setData({
      campus: getCampus(),
      compare: o.compare === '1',
      query: (o.q || '').slice(0, 40),
      novel: o.new === '1',
      breakfast: o.breakfast === '1',
    });
  },
  onShow() {
    if (this.data.campus.id !== getCampus().id) {
      this.pool = [];
      this.setData({ campus: getCampus(), swap: '', floorOnly: false, expanded: false });
    }
    const cutoff = require('../../services/records').chinaDay(new Date(Date.now() - 6 * 86400000));
    this.recent = new Set(
      list('meals')
        .filter((m) => m.campusId === this.data.campus.id && m.day >= cutoff)
        .flatMap((m) => [m.name, ...core.history(m).map((d) => d.name)])
    );
    this.update(core.state());
    return this.load();
  },
  onUnload() {
    clearTimeout(this.timer);
    clearTimeout(this.undoTimer);
    this.req = (this.req || 0) + 1;
  },
  update(s) {
    if (!s.rows.length) this.setData({ swap: '', floorOnly: false });
    this.setData({ s, saved: list('sets-' + s.campusId), custom: s.budget ? yuan(s.budget) : '' });
    this.filter();
  },
  filter() {
    const { s, sort, swap, floorOnly, compare } = this.data;
    const base = s.rows[0],
      replacing = s.rows.find((x) => x.id === swap);
    const limit = s.left + (replacing ? replacing.price * replacing.qty : 0);
    let rows = this.pool.filter(
      (d) =>
        compare ||
        ((!this.data.novel || !this.recent.has(d.name)) &&
          (!this.data.breakfast || core.breakfast(d)) &&
          d.priced &&
          (!s.budget || d.price <= limit) &&
          (!floorOnly || !base || (d.venueId === base.venueId && d.floor === base.floor)) &&
          d.id !== swap)
    );
    if (compare) rows = core.order(rows, sort);
    else
      rows = rows.sort(
        (a, b) =>
          Number(s.rows.some((x) => x.id === a.id)) - Number(s.rows.some((x) => x.id === b.id)) ||
          (b.score || 0) - (a.score || 0)
      );
    this.setData({
      choices: rows.map((d) => ({ ...d, qty: s.rows.find((x) => x.id === d.id)?.qty || 0 })),
      replacing: replacing?.name || '',
    });
  },
  async load(append = false) {
    const req = (this.req = (this.req || 0) + 1);
    const { campus, query, next } = this.data;
    if (!append) {
      this.pool = [];
      this.setData({ choices: [], next: null });
    }
    this.setData({ busy: true, error: '' });
    let cursor = append === true ? next : null;
    try {
      for (let i = 0; i < 3; i++) {
        const r = await core.fetchPage(campus.id, query.trim(), cursor);
        if (req !== this.req) return;
        this.pool = [...new Map([...this.pool, ...r.items].map((d) => [d.id, d])).values()];
        cursor = r.next;
        this.setData({ next: cursor });
        this.filter();
        if (!cursor || this.data.choices.length >= 6) break;
      }
    } catch (e) {
      if (this.req === req) this.setData({ error: e.message });
    } finally {
      if (this.req === req) this.setData({ busy: false });
    }
  },
  more() {
    return this.load(!!this.data.next);
  },
  input(e) {
    this.req++;
    this.pool = [];
    this.setData({ query: e.detail.value, busy: true, choices: [], next: null });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.load(), 240);
  },
  submitSearch() {
    clearTimeout(this.timer);
    return this.load();
  },
  clear() {
    this.setData({ query: '' });
    return this.submitSearch();
  },
  mode(e) {
    this.setData({
      compare: e.currentTarget.dataset.tab === 'compare',
      swap: '',
      query: '',
      expanded: false,
      breakfast: false,
    });
    return this.submitSearch();
  },
  clearBreakfast() {
    this.setData({ breakfast: false });
    this.filter();
  },
  toggleNovel() {
    this.setData({ novel: !this.data.novel });
    this.filter();
  },
  toggleFloor() {
    this.setData({ floorOnly: !this.data.floorOnly });
    this.filter();
  },
  sort(e) {
    this.setData({ sort: e.currentTarget.dataset.key });
    this.filter();
  },
  budget(e) {
    this.setBudget(Number(e.currentTarget.dataset.n) * 100);
  },
  custom(e) {
    const t = e.detail.value.trim();
    if (!t) return this.setBudget(0);
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) {
      this.setData({ custom: this.data.s.budget ? yuan(this.data.s.budget) : '' });
      return this.notify('请输入 999 元以内的金额');
    }
    this.setBudget(Math.round(Number(t) * 100));
  },
  setBudget(n) {
    if (this.data.saving || this.data.s.budget === n) return;
    try {
      this.update(core.persist(this.data.s, this.data.s.rows, n));
    } catch (e) {
      this.notify(e.message);
    }
  },
  notify(title) {
    wx.showToast({ title, icon: 'none' });
  },
  edit(e) {
    if (this.data.saving) return;
    const { id, op } = e.currentTarget.dataset,
      { s, swap } = this.data;
    const d = (op === 'add' ? this.pool : s.rows).find((x) => x.id === id);
    try {
      const next = core.change(s, d, op === 'minus' ? -1 : 1, op === 'add' ? swap : '');
      this.undoRows = s.rows;
      this.undoRev = next.rev;
      this.setData({ swap: '', undo: true, pulse: id });
      this.update(next);
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light', fail() {} });
      clearTimeout(this.undoTimer);
      this.undoTimer = setTimeout(() => this.setData({ undo: false, pulse: '' }), 3400);
    } catch (err) {
      this.notify(err.message);
    }
  },
  undo() {
    if (this.data.saving) return;
    const s = this.data.s;
    if (this.undoRev !== s.rev) return this.setData({ undo: false });
    try {
      this.update(core.persist(s, this.undoRows));
      this.setData({ undo: false, swap: '' });
    } catch (e) {
      this.notify(e.message);
    }
  },
  swap(e) {
    this.setData({
      swap: this.data.swap === e.currentTarget.dataset.id ? '' : e.currentTarget.dataset.id,
      compare: false,
      expanded: false,
    });
    this.clear();
  },
  open(e) {
    wx.navigateTo({ url: '/pages/dish/index?id=' + encodeURIComponent(e.currentTarget.dataset.id) });
  },
  expand() {
    this.setData({ expanded: !this.data.expanded });
  },
  saveSet() {
    const { s, saved } = this.data;
    const ids = s.rows.map((x) => ({ id: x.id, qty: x.qty })),
      key = JSON.stringify(ids);
    const row = { id: createId(), key, rows: ids, name: s.rows.map((x) => x.name).join(' + ') };
    if (write('sets-' + s.campusId, [row, ...saved.filter((x) => x.key !== key)].slice(0, 12))) {
      this.update(s);
      this.notify('已保存到常吃组合');
    }
  },
  forget(e) {
    const { s, saved } = this.data;
    if (
      write(
        'sets-' + s.campusId,
        saved.filter((x) => x.id !== e.currentTarget.dataset.id)
      )
    )
      this.update(s);
  },
  restore(e) {
    const { saved, s } = this.data,
      row = saved.find((x) => x.id === e.currentTarget.dataset.id);
    if (!row || this.data.saving) return;
    const run = async () => {
      try {
        this.setData({ saving: true });
        this.update(await core.refresh(s, row.rows));
        this.setData({ expanded: false, swap: '', undo: false, compare: false });
      } catch (err) {
        this.notify(err.message);
      } finally {
        this.setData({ saving: false });
      }
    };
    if (!s.count) return run();
    wx.showModal({
      title: '替换当前餐盘？',
      content: row.name,
      success: (r) => {
        if (r.confirm) run();
      },
    });
  },
  async log() {
    if (this.data.saving || !this.data.s.count) return;
    const { s } = this.data;
    this.setData({ saving: true });
    try {
      const fresh = await core.refresh(s);
      if (fresh.rev !== s.rev) {
        this.update(fresh);
        return this.notify('菜单有变化，核对后再记餐');
      }
      this.update(core.record(fresh));
      this.setData({ undo: false });
      wx.switchTab({ url: '/pages/diary/index' });
    } catch (e) {
      this.notify(e.message);
    } finally {
      this.setData({ saving: false });
    }
  },
  mates() {
    wx.navigateTo({ url: '/pages/mates/index?budget=' + this.data.s.budget });
  },
});
