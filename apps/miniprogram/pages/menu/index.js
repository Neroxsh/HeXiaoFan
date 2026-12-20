const { describeDish, symbol, stallArt, venueArt } = require('../../services/catalog');
const { getCampus } = require('../../services/local');
const community = require('../../services/community');
const { standalone, food } = require('../../services/venue-types');
const categories = ['全部', '米饭', '面食', '小吃', '蔬菜', '肉蛋鱼', '豆制品', '水果', '饮品'];
const prices = [
  { name: '不限价格', value: '' },
  { name: '8元以下', value: 'under8' },
  { name: '8–15元', value: '8to15' },
  { name: '15元以上', value: 'over15' },
];
const windowScores = [
  { name: '不限评分', value: 0 },
  { name: '7分及以上', value: 7 },
  { name: '8分及以上', value: 8 },
  { name: '9分及以上', value: 9 },
];
const dishScores = [
  { name: '不限评分', value: 0 },
  { name: '7分及以上', value: 7 },
  { name: '8分以上', value: 8 },
  { name: '9分以上', value: 9 },
];
const scoresFor = (mode) => (mode === 'windows' ? windowScores : dishScores);
const makeStars = (score) => {
  if (typeof score !== 'number' || score <= 0) return ['empty', 'empty', 'empty', 'empty', 'empty'];
  const half = Math.round(Math.max(0, Math.min(10, score)));
  return [0, 1, 2, 3, 4].map((i) => (half >= (i + 1) * 2 ? 'full' : half === i * 2 + 1 ? 'half' : 'empty'));
};
const windowDisplay = (x) => {
  const label=x.name||x.windowName||'';
  const mark=(x.windowName||label).match(/^0*(100|[1-9]\d?)\s*(?:号(?:窗口)?|[.．、·-]|$)\s*[.．、·-]?\s*/);
  const short=mark&&label.startsWith(mark[0])?label.slice(mark[0].length).trim():label;
  const visibleScore = typeof x.score === 'number' && x.score >= 7 && x.score <= 10;
  return ({
  badge:mark?.[1]||'',shortName:short||'窗口',
  ...x,
  symbol: symbol(x.name),
  toy: stallArt(x.name),
  scoreLabel: visibleScore ? x.score.toFixed(1) : '',
  stars: makeStars(visibleScore ? x.score : 0),
});};
const clean = {
  query: '',
  category: '全部',
  priceIndex: 0,
  scoreIndex: 0,
  activityOnly: false,
};
Page({
  ...require('../../services/glide'),
  turnPage(direction) {
    const mode = direction > 0 ? 'dishes' : 'windows';
    if (mode !== this.data.mode && !this.data.filterOpen)
      return this.changeMode({ currentTarget: { dataset: { mode } } });
  },
  ...require('../../services/plate').methods,
  data: {
    venue: {},
    floor: '',
    window: '',
    windowId: '',
    selected: null,
    mode: 'windows',
    items: [],
    dishes: [],
    next: null,
    loading: false,
    ready: false,
    error: '',
    scrollTop: 0,
    admin: false,
    filterOpen: false,
    filters: [],
    categories,
    prices: prices.map((p) => p.name),
    scores: windowScores.map((s) => s.name),
    ...clean,
  },
  async onLoad({ id }) {
    try {
      const flow = require('../../services/flow');
      const campusId = getCampus().id;
      const cached = flow.preview(id, campusId);
      community.warm('account');
      community.warm('windowCatalog', community.firstWindows(campusId, id));
      const venues = cached ? [] : await community.venues(campusId);
      const venue = cached || venues.find((v) => v.id === id);
      if (!venue) throw Error('场所暂不可查看');
      const singleShop = standalone(venue.kind);
      this.setData(
        {
          venue,
          preparing: !!cached,
          venueArt: venue.art || venueArt(venue, venues.indexOf(venue)),
          singleShop,
          nonFood: !food(venue.kind),
          floor: '',
          ready: true,
        },
        () => require('../../services/flow').enter(this, id, '.venue-thumb'),
      );
      this.initialized = true;
      const initialVersion = community.revisionKey();
      this.firstRole = this.updateRole(true);
      this.initializing = true;
      await this.load();
      if (singleShop && this.data.items.length) {
        return wx.redirectTo({
          url: '/pages/dish/index?kind=window&id=' + encodeURIComponent(this.data.items[0].id),
        });
      }
      this.initializing = false;
      this.shown = true;
      this.shownAt = Date.now();
      this.shownVersion = initialVersion;
    } catch (e) {
      this.setData({ ready: true, error: e.message });
    }
  },
  async updateRole(stage=false) {
    try {
      const a = (await community.call('account')).account;
      if(stage) return {admin:a?.role==='admin',merchant:a?.role==='merchant'?a:null};
      if (!this.flowGone)
        this.setData({ admin: a?.role === 'admin', merchant: a?.role === 'merchant' ? a : null });
    } catch {
      if(stage) return {admin:false,merchant:null};
      if (!this.flowGone) this.setData({ admin: false, merchant: null });
    }
  },
  async onShow() {
    this.syncPlate();
    require('../../services/flow').resume(this);
    if (!this.initialized || this.initializing) return;
    const version = community.revisionKey();
    if (
      this.shown &&
      this.shownVersion === version &&
      Date.now() - this.shownAt < 30000 &&
      !this.data.error
    )
      return;
    this.shownVersion = version;
    this.shownAt = Date.now();
    this.firstRole=this.updateRole(true);
    if (this.shown || this.data.venue.art) {
      const returning = this.shown;
      try {
        const updated = (await community.venues(this.data.venue.campusId)).find(
          (v) => v.id === this.data.venue.id,
        );
        if (updated) this.setData({ venue: updated });
      } catch {}
      if (returning && !this.data.loading) await this.load(false, true);
    }
    this.shown = true;
  },
  async load(append = false, retain = false) {
    if (append && this.data.loading) return;
    const n = (this.request || 0) + 1;
    this.request = n;
    const d = this.data;
    const filters = [];
    if (d.category !== '全部') filters.push({ key: 'category', label: d.category });
    if (d.priceIndex) filters.push({ key: 'priceIndex', label: d.prices[d.priceIndex] });
    if (d.scoreIndex) filters.push({ key: 'scoreIndex', label: d.scores[d.scoreIndex] });
    if (d.activityOnly) filters.push({ key: 'activityOnly', label: '活动中' });
    const action = d.mode === 'windows' ? 'windowCatalog' : 'dishes';
    const payload = {
      campusId: d.venue.campusId,
      venueId: d.venue.id,
      floor: d.floor,
      window: d.window,
      query: d.query,
      category: d.category,
      price: prices[d.priceIndex].value,
      minScore: (scoresFor(d.mode)[d.scoreIndex] || windowScores[0]).value,
      activityOnly: d.activityOnly,
      after: append ? d.next : null,
    };
    this.setData({
      filters,
      loading: true,
      error: '',
      ...(append || retain ? {} : { items: [], dishes: [], next: null, scrollTop: 0, waitingGrid:false }),
    });
    try {
      // Keep the same scroll-view and keyed rows alive while refreshing on return.
      const r = await community.call(action, payload, retain);
      const rows = [...r.items];
      let next = r.next;
      const pages = retain ? this.loadedPages || 1 : 1;
      let fetched = 1;
      while (next && fetched < pages && n === this.request) {
        const more = await community.call(action, { ...payload, after: next }, true);
        next = more.next;
        rows.push(...more.items);
        fetched++;
      }
      if (n !== this.request) return;
      this.shownAt = Date.now();
      this.loadedPages = append ? (this.loadedPages || 1) + 1 : fetched;
      let items = [
        ...(append ? d.items : []),
        ...rows.map((x) => (action === 'dishes' ? describeDish(x) : windowDisplay(x))),
      ];
      items = [...new Map(items.map((x) => [x.id, x])).values()];
      const role=this.firstRole?await this.firstRole:{};
      if(n!==this.request||this.flowGone)return;
      this.firstRole=null;
      const tracked = (action === 'dishes' ? items.slice(0, 6).filter((x) => x.photo) : items.slice(0, 6)).map((x) => x.id);
      const gate=!retain&&!append&&tracked.length;
      if(gate){
        this.pendingImages=new Set(tracked);
        clearTimeout(this.releaseGrid);
        this.releaseGrid=setTimeout(()=>this.showGrid(n),620);
      }
      this.setData({
        ...role, waitingGrid:!!gate, batch:n,
        items,
        dishes: action === 'dishes' ? items : [],
        next: next || null,
        loading: false,
      });
    } catch (e) {
      if (n === this.request) this.setData({ loading: false, error: e.message });
    }
  },
  changeFloor(e) {
    if(e.currentTarget.dataset.floor===this.data.floor)return;
    const levels = ['', ...(this.data.venue.floors || [])],
      dir = levels.indexOf(e.currentTarget.dataset.floor) > levels.indexOf(this.data.floor);
    this.setData({
      floorMotion: dir ? 'floor-up' : 'floor-down',
      floor: e.currentTarget.dataset.floor,
      window: '',
      windowId: '',
      selected: null,
      mode: 'windows',
      scoreIndex: 0,
      scores: windowScores.map((s) => s.name),
    });
    this.load();
  },
  changeMode(e) {
    if (this.data.mode === e.currentTarget.dataset.mode) return;
    this.setData({
      mode: e.currentTarget.dataset.mode,
      window: '',
      windowId: '',
      selected: null,
      scoreIndex: 0,
      scores: scoresFor(e.currentTarget.dataset.mode).map((s) => s.name),
    });
    this.load();
  },
  search(e) {
    clearTimeout(this.timer);
    this.request = (this.request || 0) + 1;
    this.setData({ query: e.detail.value, loading: true });
    this.timer = setTimeout(() => this.load(), 260);
  },
  clearQuery() {
    clearTimeout(this.timer);
    this.setData({ query: '' });
    return this.load();
  },
  removeFilter(e) {
    const key = e.currentTarget.dataset.filter;
    if (!this.data.filters.some((f) => f.key === key)) return;
    this.setData({ [key]: clean[key] });
    return this.load();
  },
  retry() {
    return this.load(false, true);
  },
  toggleFilter() {
    this.setData({ filterOpen: !this.data.filterOpen });
  },
  chooseCategory(e) {
    this.setData({ category: e.currentTarget.dataset.value });
    this.load();
  },
  choosePrice(e) {
    this.setData({ priceIndex: Number(e.detail.value) });
    this.load();
  },
  chooseScore(e) {
    this.setData({ scoreIndex: Number(e.detail.value) });
    this.load();
  },
  toggleActivity() {
    this.setData({ activityOnly: !this.data.activityOnly });
    this.load();
  },
  resetFilters() {
    this.setData(clean);
    this.load();
  },
  openWindow(e) {
    return this.windowDetail(e);
  },
  venueReviews() {
    wx.navigateTo({
      url: '/pages/dish/index?kind=venue&id=' + encodeURIComponent(this.data.venue.id),
    });
  },
  contribute() {
    const { venue, floor } = this.data;
    wx.showActionSheet({
      itemList: ['窗口', '窗口菜单', '场所与楼层'],
      success: ({ tapIndex }) =>
        require('../../services/workshop').workspace(['window', 'menu', 'place'][tapIndex], venue, floor),
    });
  },
  windowDetail(e) {
    const row = this.data.items.find((x) => x.id === e.currentTarget.dataset.id);
    community.warm('windowInfo', { id: e.currentTarget.dataset.id });
    if (row?.windowName && row.campusId) community.warm('dishes', community.windowMenu(row));
    const id = e.currentTarget.dataset.id;
    require('../../services/flow').source(
      this,
      id,
      row?.photo || (row && '/assets/market-' + row.toy + '.png'),
      '#food-' + id,
    );
    wx.navigateTo({
      url: '/pages/dish/index?kind=window&id=' + encodeURIComponent(id),
    });
  },
  more() {
    if (this.data.next && !this.data.loading) return this.load(true);
  },
  submit() {
    const d = this.data;
    wx.navigateTo({
      url:
        '/pages/submit/index?venue=' +
        encodeURIComponent(d.venue.id) +
        '&floor=' +
        encodeURIComponent(d.floor || d.venue.floors[0] || '一楼') +
        '&window=' +
        encodeURIComponent(d.window),
    });
  },
  openDish(e) {
    const d = this.data.items.find((x) => x.id === e.currentTarget.dataset.id);
    if (d) community.rememberDish(d);
    if (d)
      require('../../services/flow').source(
        this,
        d.id,
        d.photo || '/assets/felt-' + d.felt + '.png',
        '#food-' + d.id,
      );
    wx.navigateTo({
      url: '/pages/dish/index?id=' + encodeURIComponent(e.currentTarget.dataset.id),
    });
  },
  imageReady(e){
    const {row,batch}=e.currentTarget.dataset;
    if(+batch!==this.request || !this.pendingImages)return;
    this.pendingImages.delete(row);
    if(!this.pendingImages.size)this.showGrid(+batch);
  },
  showGrid(n){
    if(this.flowGone||n!==this.request)return;
    clearTimeout(this.releaseGrid);
    this.pendingImages=null;
    this.setData({waitingGrid:false});
  },
  adminAddWindow() {
    const {venue,floor}=this.data;
    wx.navigateTo({url:'/pages/submit/index?kind=window&venue='+encodeURIComponent(venue.id)+'&floor='+encodeURIComponent(floor||venue.floors[0])});
  },
  adminAddDish() {
    this.addDialog('addDish');
  },
  addDialog(op) {
    this.setData({
      adminEdit: {
        op,
        windowName: this.data.window || '',
        name: '',
        price: '',
        floor: this.data.floor || this.data.venue.floors[0],
      },
      adminFloorIndex: Math.max(0, this.data.venue.floors.indexOf(this.data.floor)),
    });
  },
  adminField(e) {
    this.setData({
      ['adminEdit.' + e.currentTarget.dataset.field]: e.detail.value,
    });
  },
  adminFloor(e) {
    const i = Number(e.detail.value);
    this.setData({
      adminFloorIndex: i,
      'adminEdit.floor': this.data.venue.floors[i],
    });
  },
  closeAdmin() {
    this.setData({ adminEdit: null });
  },
  noop() {},
  async saveAdmin() {
    if (this.saving) return;
    this.saving = true;
    try {
      await community.call('adminCatalog', {
        ...this.data.adminEdit,
        campusId: this.data.venue.campusId,
        venueId: this.data.venue.id,
      });
      this.closeAdmin();
      await this.load();
    } catch (e) {
      wx.showToast({ title: e.message, icon: 'none' });
    } finally {
      this.saving = false;
    }
  },
  archive(e) {
    const {id,name} = e.currentTarget.dataset;
    const op = name ? 'deleteWindow' : 'archiveDish';
    wx.showModal({
      title: name ? '永久删除窗口？' : '确认下架？',
      content: name ? '将永久删除「'+name+'」和全部所属菜品，无法恢复。' : '此菜品将从公开菜单隐藏，历史数据保留。',
      confirmText: name ? '永久删除' : '下架',
      confirmColor: '#B43230',
      success: async (r) => {
        if (!r.confirm) return;
        try {
          await community.call('adminCatalog', { op, id, confirmName:name });
          await this.load();
        } catch (err) {
          wx.showToast({ title: err.message, icon: 'none' });
        }
      },
    });
  },
  onUnload() {
    clearTimeout(this.releaseGrid);
    require('../../services/flow').stop(this);
    clearTimeout(this.flyTimer);
    clearTimeout(this.timer);
    this.request = (this.request || 0) + 1;
  },
});
