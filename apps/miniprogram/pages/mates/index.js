const { getCampus, read, write } = require('../../services/local');
const { campuses, describeDish } = require('../../services/catalog');
const { fetchPage } = require('../../services/plate');
const community = require('../../services/community');
Page({
  data: {
    status: 'new',
    items: [],
    picked: [],
    budget: 1200,
    budgets: [800, 1200, 1500, 2000, 0],
    busy: false,
    error: '',
    host: false,
  },
  async onLoad(options = {}) {
    const c = getCampus();
    const limit = Number(options.budget);
    const last = read('pair-' + c.id, null);
    if (last && last.expires <= Date.now()) write('pair-' + c.id, null);
    const budget = Number.isInteger(limit) && limit >= 0 && limit < 100000 ? limit : 1200;
    const budgets = this.data.budgets.includes(budget) ? this.data.budgets : [800, 1200, budget, 2000, 0];
    this.startCampus = c.id;
    this.lastInvite = last?.expires > Date.now() ? last.invite : '';
    this.setData({ campus: c, budget, budgets, previous: !!this.lastInvite });
    this.invite = options.invite || '';
    if (this.invite) {
      this.setData({ status: 'opening' });
      return this.refresh();
    }
    return this.candidates();
  },
  onShow() {
    if (this.expires && this.expires <= Date.now()) this.end();
    else if (this.hidden && this.data.status === 'waiting') this.refresh();
    this.hidden = false;
  },
  end() {
    clearTimeout(this.countdown);
    this.expires = 0;
    const k = 'pair-' + this.startCampus;
    if (read(k, null)?.invite === this.invite) write(k, null);
    this.invite = '';
    this.setData({ status: 'closed', host: false, items: [], picked: [], previous: false, error: '' });
  },
  onHide() {
    this.hidden = true;
  },
  onUnload() {
    this.disposed = true;
    clearTimeout(this.countdown);
    this.generation = (this.generation || 0) + 1;
  },
  async candidates(next = false) {
    const seq = (this.generation = (this.generation || 0) + 1);
    const { campus, budget } = this.data;
    this.setData({ busy: true, error: '' });
    let cursor = next === true ? this.data.next : null;
    if (!cursor) this.pool = [];
    try {
      for (let i = 0; i < 3; i++) {
        const r = await fetchPage(campus.id, '', cursor);
        if (this.generation !== seq) return;
        this.pool.push(...r.items.filter((d) => d.priced && (!budget || d.price <= budget)));
        cursor = r.next;
        if (!cursor || this.pool.length >= 8) break;
      }
      this.pool = [...new Map(this.pool.map((x) => [x.id, x])).values()];
      this.setData({ next: cursor });
      this.shuffle();
    } catch (e) {
      if (this.generation === seq) this.setData({ error: e.message });
    } finally {
      if (this.generation === seq) this.setData({ busy: false });
    }
  },
  shuffle() {
    const all = [...this.pool];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    this.setData({ items: all.slice(0, 8), picked: [], canShuffle: all.length > 8 });
  },
  another() {
    if (this.data.next) return this.candidates(true);
    this.shuffle();
  },
  budget(e) {
    this.setData({ budget: Number(e.currentTarget.dataset.n), items: [], picked: [], next: null });
    return this.candidates();
  },
  select(e) {
    if (this.data.busy) return;
    const { items } = this.data,
      i = e.currentTarget.dataset.i;
    if (!items[i]) return;
    const updated = items.map((x, k) => (k === Number(i) ? { ...x, selected: !x.selected } : x));
    this.setData({ items: updated, picked: updated.filter((x) => x.selected).map((x) => x.id) });
  },
  resume() {
    this.invite = this.lastInvite;
    this.setData({ status: 'opening' });
    return this.refresh();
  },
  refresh() {
    return this.run('readPair');
  },
  send() {
    return this.run(this.data.status === 'new' ? 'startPair' : 'acceptPair');
  },
  cancel() {
    return this.run('cancelPair');
  },
  async run(action) {
    if (this.data.busy) return;
    const { items, campus, picked, budget } = this.data;
    this.setData({ busy: true, error: '' });
    try {
      if (action !== 'readPair' && !(await community.call('account')).account)
        await community.call('login');
      const payload =
        action === 'startPair'
          ? { campusId: campus.id, ids: items.map((d) => d.id), budget, likes: picked }
          : { invite: this.invite, ...(action === 'acceptPair' ? { likes: picked } : {}) };
      const r = await community.call(action, payload);
      if (action === 'startPair') {
        this.invite = r.invite;
        write('pair-' + campus.id, { invite: r.invite, expires: r.expires });
      }
      if (this.disposed) return;
      if (action === 'cancelPair') return this.end();
      if (r.expires) {
        clearTimeout(this.countdown);
        this.expires = r.expires;
        const remaining = r.expires - Date.now();
        if (remaining <= 0) return this.end();
        this.countdown = setTimeout(() => this.end(), remaining);
        this.countdown?.unref?.();
      }
      const c = campuses.find((x) => x.id === r.campusId) || campus;
      this.setData({
        status: r.status,
        host: !!r.host || action === 'startPair',
        campus: c,
        budget: r.budget ?? budget,
        items: (r.items || []).map(describeDish),
        picked: [],
        until: r.expires ? new Date(r.expires + 28800000).toISOString().slice(11, 16) : '',
      });
    } catch (e) {
      if (e.message?.includes('邀请已结束')) return this.end();
      this.setData({ error: e.message || '网络异常，请重试' });
    } finally {
      this.setData({ busy: false });
    }
  },
  again() {
    wx.redirectTo({ url: '/pages/mates/index' });
  },
  open(e) {
    wx.navigateTo({ url: '/pages/dish/index?id=' + encodeURIComponent(e.currentTarget.dataset.id) });
  },
  onShareAppMessage(e) {
    if (
      this.data.status === 'waiting' &&
      this.data.host &&
      this.invite &&
      this.expires > Date.now() &&
      e?.from === 'button'
    )
      return { title: '今天一起吃什么？来选你想吃的', path: '/pages/mates/index?invite=' + this.invite };
    return { title: '饭小团 · 饭搭子', path: '/pages/mates/index' };
  },
});
