const { describeDish } = require('../../services/catalog');
const { getCampus, chooseCampus, read, list, write } = require('../../services/local');
const community = require('../../services/community');
const { standalone } = require('../../services/venue-types');
const { currentMealType, chinaDay } = require('../../services/records');
const match = (rows, q) =>
  rows.filter(
    (v) => q && [v.name, v.displayName || '', v.kind].join(' ').toLowerCase().includes(q.toLowerCase())
  );
const detail = (id, kind = 'dish') =>
  wx.navigateTo({
    url: '/pages/dish/index?kind=' + kind + '&id=' + encodeURIComponent(id),
  });
const empty = {
  venues: [],
  dining: [],
  shops: [],
  matchedVenues: [],
  foodEvents: [],
  lifeEvents: [],
  settings: {},
  lifeKinds: [],
  life: '全部',
};
Page({
  data: {
    dusk: false,
    budgets: [0, 8, 12, 15],
    budget: 0,
    ticket: false,
    rolling: false,
    section: 'food',
    lifeOptions: [
      { kind: '水果店', art: 'fruit' },
      { kind: '理发店', art: 'barber' },
      { kind: '便利店', art: 'store' },
      { kind: '其他', art: 'snack' },
    ],
    campus: {},
    ...empty,
    query: '',
    hasQuery: false,
    dishes: [],
    windows: [],
    next: null,
    moreWindows: null,
    loading: false,
    fetching: true,
    error: '',
    directoryError: '',
    safe: 32,
    nav: 34,
    requestId: 0,
  },
  ...require('../../services/plate').methods,
  compare() {
    wx.navigateTo({ url: '/pages/tray/index?compare=1&q=' + encodeURIComponent(this.data.query || '') });
  },
  mates() {
    wx.navigateTo({ url: '/pages/mates/index' });
  },
  focusAction() {
    const { spot } = this.data;
    if (spot.act === 'history') {
      write('notice-' + this.data.campus.id, '');
      return wx.navigateTo({ url: '/pages/submissions/index?id=' + encodeURIComponent(spot.id) });
    }
    if (spot.act === 'life') {
      const { venues } = this.data;
      this.setData({ life: venues.some((v) => v.kind === '水果店') ? '水果店' : '全部' });
      this.directory(venues);
      return this.switchSection({ currentTarget: { dataset: { section: 'life' } } });
    }
    if (spot.act === 'breakfast') return wx.navigateTo({ url: '/pages/tray/index?breakfast=1' });
    if (spot.act === 'tonight') return wx.navigateTo({ url: '/pages/tray/index?new=1' });
    if (['diary', 'scan', 'saved', 'viewTray'].includes(spot.act)) return this[spot.act]();
  },
  async todaySpot(latest, campus, seq) {
    this.syncPlate();
    const { plate, favorites } = this.data;
    const hour = new Date(Date.now() + 28800000).getUTCHours();
    const meal = currentMealType();
    let spot = plate.count
      ? {
          label: '餐盘里有 ' + plate.count + ' 份',
          note: '¥' + plate.amount + ' · 继续搭配',
          act: 'viewTray',
        }
      : latest?.type === ['早餐', '午餐', '晚餐', '加餐'][meal]
        ? { label: '今天记了 ' + this.data.todayMeal.count + ' 餐', note: latest.name, act: 'diary' }
        : meal === 0
          ? { label: '早安，去吃早饭', note: '找早餐', act: 'breakfast' }
          : hour >= 14 && hour < 17
            ? { label: '下午，去买点水果', note: '逛校园', act: 'life' }
            : meal === 2
              ? { label: '晚饭换换口味', note: '看看最近没吃过的', act: 'tonight' }
                : favorites.length
                  ? { label: '收藏的 ' + favorites.length + ' 道菜', note: '我的收藏', act: 'saved' }
                  : latest
                    ? {
                        label: '今天记了 ' + this.data.todayMeal.count + ' 餐',
                        note: latest.name,
                        act: 'diary',
                      }
                    : {
                        label: plate.budget
                          ? require('../../services/catalog').yuan(plate.budget) + ' 元怎么搭？'
                          : '今天想吃什么？',
                        note: '打开餐盘',
                        act: 'viewTray',
                      };
    this.setData({ spot });
    const id = read('notice-' + campus.id, '');
    if (id)
      try {
        const r = await community.call('history', { id });
        const d = r.items.find((x) => x.id === id && x.campusId === campus.id);
        if (seq === this.seq && d)
          this.setData({
            spot: {
              label:
                d.status === 'approved'
                  ? '共建已通过'
                  : d.status === 'rejected'
                    ? '投稿有反馈'
                    : '投稿审核中',
              note: d.title,
              act: 'history',
              id,
            },
          });
      } catch {}
  },
  toggleSky() {
    const dusk = !this.data.dusk;
    this.setData({ dusk });
    this.syncSky();
    write('home-dusk', dusk);
  },
  syncSky() {
    if (typeof wx.setNavigationBarColor !== 'function') return;
    const { dusk, section } = this.data;
    wx.setNavigationBarColor({
      frontColor: dusk ? '#ffffff' : '#000000',
      backgroundColor: dusk
        ? section === 'life'
          ? '#223e54'
          : '#1b3544'
        : section === 'life'
          ? '#eaf3e9'
          : '#e6f0fa',
      animation: { duration: 320, timingFunc: 'easeInOut' },
    });
  },
  beginSwipe(e) {
    this.dragStartTime=e.timeStamp;
    this.origin = !this.data.ticket && !this.data.hasQuery && e.touches.length === 1 ? e.touches[0] : null;
  },
  cancelSwipe() {
    this.origin = null;
    if (this.data.pull) this.setData({ pull: false, pullStyle: '' });
  },
  dragSection(e) {
    if (!this.origin || this.data.ticket || this.data.hasQuery) return;
    if (e.touches.length !== 1) return this.cancelSwipe();
    const dx = e.touches[0].clientX - this.origin.clientX,
      dy = e.touches[0].clientY - this.origin.clientY;
    if (Math.abs(dy) > 14 && Math.abs(dx) < Math.abs(dy) * 2) return this.cancelSwipe();
    if (Math.abs(dx) < 6 && !this.data.pull) return;
    const t = Math.max(0, Math.min(1, (this.data.section === 'life' ? 1 : 0) - dx / 110));
    const stretch = 1 + Math.sin(t * Math.PI) * .26;
    const edge = (dx>0)===(this.data.section==='food');
    const shift=Math.round((edge?13:48)*Math.tanh(dx/100));
    const dragStyle='transform:translate3d('+shift+'px,0,0) scale('+(1-Math.abs(shift)*.00055).toFixed(3)+')';
    const pullStyle =
      'transform:translateX(' +
      Math.round(t * 57) +
      'px);width:' +
      Math.round((36 + t * 38) * stretch) +
      'px';
    if (this.data.pullStyle !== pullStyle||this.data.dragStyle!==dragStyle)
      this.setData({
        pull: true,
        pullStyle,dragStyle,
        lean: 'transform:translateX(-' + Math.round(8 * t) + 'px) rotate(-' + Math.round(16 * t) + 'deg)',
        panStyle: 'transform:translateX(-' + (t * 100).toFixed(1) + '%)',
      });
  },
  finishSwipe(e) {
    const a = this.origin,
      b = e.changedTouches[0];
    if (!a || !b || this.data.ticket || this.data.hasQuery) return this.cancelSwipe();
    const dx=b.clientX-a.clientX, dy=b.clientY-a.clientY;
    const dt=e.timeStamp-this.dragStartTime;
    const threshold=dt>0 && dt<200 && Math.abs(dx)/dt>.6 ? 38 : 60;
    if(Math.abs(dx)<threshold||Math.abs(dx)<Math.abs(dy)*2)return this.cancelSwipe();
    const section=dx<0?'life':'food';
    if(section===this.data.section)return this.cancelSwipe();
    this.origin=null;
    this.switchSection({currentTarget:{dataset:{section}}});
  },
  switchSection(e) {
    const section = e.currentTarget.dataset.section;
    if(section===this.data.section)return this.cancelSwipe();
    write('home-section', section);
    this.setData({ section, pull:false,pullStyle:'',pick:null,showSaved:false });
    this.syncSky();
  },
  boop(){
    if(this.data.bobbing)return;
    this.setData({bobbing:true});
    this.boopTimer=setTimeout(()=>this.setData({bobbing:false}),840);
  },
  onLoad() {
    this.setData({
      dusk: read('home-dusk', false) === true,
      section: read('home-section', 'food') === 'life' ? 'life' : 'food',
    });
    try {
      const capsule = wx.getMenuButtonBoundingClientRect();
      if (capsule.top > 0 && capsule.height > 0) this.setData({ safe: capsule.top, nav: capsule.height });
    } catch {}
  },
  onHide(){require('../../services/review-news').stop(this);},
  async onShow() {
    require('../../services/review-news').watch(this);
    require('../../services/flow').resume(this);
    this.syncSky();
    const campus = getCampus(),
      changed = this.data.campus.id !== campus.id;
    const seq = (this.seq = (this.seq || 0) + 1);
    if (changed) {
      this.closeTicket();
      this.setData({ ...empty, showSaved: false, pick: null });
      this.clear();
    }
    this.setData({
      campus,
      fetching: changed || !this.data.venues.length,
      directoryError: '',
      greeting: ['早饭吃点啥？', '午饭吃点啥？', '晚饭吃点啥？', '今天吃点啥？'][currentMealType()],
      favorites: list('favorite-details').filter((d) => d.campusId === campus.id),
    });
    const today = chinaDay();
    const meals = list('meals').filter((m) => m.day === today && m.campusId === campus.id);
    const latest = meals[meals.length - 1];
    this.setData({
      almanac:
        Number(today.slice(5, 7)) +
        '月' +
        Number(today.slice(8)) +
        '日  ·  周' +
        '日一二三四五六'[new Date(today + 'T00:00:00Z').getUTCDay()],
      todayMeal: latest ? { type: latest.type, name: latest.name, count: meals.length } : null,
    });
    this.todaySpot(latest, campus, seq);
    const health = read('health-search', '');
    if (health) {
      write('health-search', '');
      this.search({
        detail: { value: typeof health === 'string' ? health : health.query },
        category: health.category || '',
      });
    }
    const version = community.revisionKey();
    if (!changed && this.directoryVersion === version && Date.now()-this.directoryAt < 30000) {
      this.setData({fetching:false});
      return;
    }
    const payload = { campusId: campus.id };
    const extras = async () => {
      if (typeof getApp !== 'function') return;
      await Promise.all(
        ['homeSettings', 'activities'].map(async (action) => {
          try {
            const r = await community.call(action, payload);
            if (seq !== this.seq) return;
            if (action === 'homeSettings') {
              this.setData({ settings: r });
              this.directory(this.data.venues);
            } else
              this.setData({
                foodEvents: r.items.filter((x) => !standalone(x.venueKind)).slice(0, 5),
                lifeEvents: r.items.filter((x) => standalone(x.venueKind)).slice(0, 5),
              });
          } catch {
            if (seq === this.seq)
              this.setData(action === 'activities' ? { foodEvents: [], lifeEvents: [] } : { settings: {} });
          }
        })
      );
    };
    const extra = extras();
    try {
      const venues = await community.venues(campus.id);
      if (seq === this.seq) {
        this.directoryAt=Date.now();
        this.directoryVersion=version;
        this.directory(venues);
      }
    } catch (e) {
      if (seq === this.seq) this.setData({ ...empty, directoryError: e.message });
    } finally {
      if (seq === this.seq) this.setData({ fetching: false });
    }
    await extra;
  },
  directory(rows) {
    const { settings, query, life } = this.data;
    const venues = rows
      .map((v, i) => ({
        ...v,
        art: require('../../services/catalog').venueArt(v, i),
        meta:
          standalone(v.kind) || v.kind === '小吃街'
            ? v.kind
            : (v.floors || []).map((f) => v.floorLabels?.[f] || f).join(' · ') || '食堂',
      }))
      .sort((a, b) => Number(b.id === settings.pin) - Number(a.id === settings.pin));
    const shops = venues.filter((v) => standalone(v.kind)),
      lifeKinds = ['全部', ...new Set(shops.map((v) => v.kind))];
    const active = life;
    this.setData({
      venues,
      dining: venues.filter((v) => !standalone(v.kind)),
      shops: shops.filter(
        (v) => active === '全部' || v.kind === (active === '其他' ? '其他生活服务' : active)
      ),
      lifeKinds,
      life: active,
      matchedVenues: match(venues, query.trim()),
    });
  },
  filterLife(e) {
    this.setData({
      life: this.data.life === e.currentTarget.dataset.kind ? '全部' : e.currentTarget.dataset.kind,
    });
    this.directory(this.data.venues);
  },
  async onPullDownRefresh() {
    try {
      community.invalidate();
      await this.onShow();
      if (this.data.hasQuery) this.search({ detail: { value: this.data.query } });
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  selectCampus() {
    chooseCampus(() => this.onShow());
  },
  clear() {
    this.search({ detail: { value: '' } });
  },
  keyword(e) {
    this.search({ detail: { value: e.currentTarget.dataset.q } });
  },
  search(e) {
    const query = e.detail.value,
      hasQuery = !!query.trim();
    clearTimeout(this.timer);
    this.request = (this.request || 0) + 1;
    this.setData({
      matchedVenues: match(this.data.venues, query.trim()),
      query,
      category: e.category || '',
      hasQuery,
      dishes: [],
      windows: [],
      next: null,
      moreWindows: null,
      error: '',
      loading: hasQuery,
      showSaved: false,
      pick: null,
    });
    if (hasQuery) this.timer = setTimeout(() => this.loadDishes(false), 220);
  },
  confirm() {
    if (this.data.hasQuery) {
      clearTimeout(this.timer);
      this.request++;
      return this.loadDishes(false);
    }
  },
  async loadDishes(append) {
    const request = this.request;
    const { campus, query, category, next, moreWindows, dishes, windows } = this.data;
    const data = { campusId: campus.id, query: category ? '' : query.trim() };
    this.setData({ loading: true, error: '' });
    try {
      const [r, w] = await Promise.all([
        append && !next
          ? { items: [] }
          : community.call('dishes', {
              ...data,
              category,
              foodOnly: !!category,
              after: append ? next : null,
            }),
        category || (append && !moreWindows)
          ? { items: [] }
          : community
              .call('searchWindows', {
                ...data,
                after: append ? moreWindows : null,
              })
              .catch(() => ({ items: [], unavailable: true })),
      ]);
      if (request === this.request)
        this.setData({
          dishes: [...(append ? dishes : []), ...r.items.map(describeDish)],
          windows: [...(append ? windows : []), ...w.items],
          next: r.next || null,
          moreWindows: w.next || null,
          error: w.unavailable ? '窗口搜索暂不可用，仍可浏览场所和菜品' : '',
        });
    } catch (e) {
      if (request === this.request) this.setData({ error: e.message });
    } finally {
      if (request === this.request) this.setData({ loading: false });
    }
  },
  more() {
    if (!this.data.loading && (this.data.next || this.data.moreWindows)) return this.loadDishes(true);
  },
  onReachBottom() {
    this.more();
  },
  onUnload() {
    require('../../services/review-news').stop(this);
    require('../../services/flow').stop(this);
    clearTimeout(this.timer);
    clearTimeout(this.stampTimer);clearTimeout(this.boopTimer);
    this.drawId++;
    this.seq++;
    this.request++;
  },
  openVenue(e) {
    const shop = this.data.venues.find((v) => v.id === e.currentTarget.dataset.id);
    if (shop && !standalone(shop.kind)) community.warm('windowCatalog',community.firstWindows(this.data.campus.id,shop.id));
    if (shop && !standalone(shop.kind))
      require('../../services/flow').source(
        this,
        shop.id,
        shop.photo || '/assets/market-' + shop.art + '.png',
        '#venue-' + shop.id,
        shop
      );
    if (shop?.windowId) return detail(shop.windowId, 'window');
    wx.navigateTo({
      url: '/pages/menu/index?id=' + encodeURIComponent(e.currentTarget.dataset.id),
    });
  },
  openWindow(e) {
    detail(e.currentTarget.dataset.id, 'window');
  },
  openDish(e) {
    const id = e.currentTarget.dataset.id;
    const dish = [...this.data.dishes, ...this.data.favorites, this.data.pick].find((d) => d?.id === id);
    if (dish) community.rememberDish(dish);
    detail(id);
  },
  focusSearch() {
    this.setData({ typing: true });
  },
  blurSearch() {
    this.setData({ typing: false });
  },
  addHall() {
    wx.navigateTo({ url: '/pages/submit/index?kind=venue' });
  },
  goContribute() {
    wx.switchTab({ url: '/pages/contribute/index' });
  },
  diary() {
    wx.switchTab({ url: '/pages/diary/index' });
  },
  foodRank() {
    wx.navigateTo({ url: '/pages/foodrank/index' });
  },
  scan() {
    wx.navigateTo({ url: '/pages/scanmeal/index' });
  },
  saved() {
    this.setData({ showSaved: !this.data.showSaved, pick: null });
  },
  closePick() {
    this.setData({ pick: null, showSaved: false });
  },
  shuffle() {
    if (this.data.rolling) return;
    this.seen = [];
    this.setData({
      ticket: true,
      showSaved: false,
      budget: 0,
      pick: null,
      round: 0,
      stamp: false,
      date: require('../../services/records').chinaDay(),
    });
    return this.draw();
  },
  startTear(e) {
    this.tearOrigin = !this.data.stamp && this.data.pick && e.touches.length === 1 ? e.touches[0] : null;
  },
  moveTear(e) {
    if (!this.tearOrigin) return;
    if (e.touches.length !== 1) return this.cancelTear();
    const a = this.tearOrigin,
      b = e.touches[0];
    const dy = Math.max(0, b.clientY - a.clientY);
    if (Math.abs(b.clientX - a.clientX) > dy + 12) return this.cancelTear();
    const pull = Math.min(34, Math.round(dy * 0.44));
    if (this.data.tear !== pull) this.setData({ tear: pull });
  },
  endTear(e) {
    const start = this.tearOrigin,
      end = e.changedTouches[0];
    this.cancelTear();
    if (!start || !end || !this.data.ticket) return;
    const dy = end.clientY - start.clientY;
    if (dy >= 58 && dy > Math.abs(end.clientX - start.clientX) * 1.6) this.choosePick();
  },
  cancelTear() {
    this.tearOrigin = null;
    if (this.data.tear) this.setData({ tear: 0 });
  },
  closeTicket() {
    this.cancelTear();
    this.drawId = (this.drawId || 0) + 1;
    this.setData({ ticket: false, pick: null, rolling: false });
  },
  noop() {},
  budget(e) {
    if (this.data.rolling) return;
    this.setData({ budget: Number(e.currentTarget.dataset.value) });
    return this.draw();
  },
  async draw() {
    if (this.data.rolling) return;
    this.cancelTear();
    const { campus, budget } = this.data;
    const drawId = (this.drawId = (this.drawId || 0) + 1);
    this.setData({ rolling: true, stamp: false, pick: null, drawError: '' });
    try {
      const { dish } = await community.call('random', {
        campusId: campus.id,
        maxPrice: budget * 100,
        exclude: this.seen,
      });
      if (drawId !== this.drawId || campus.id !== this.data.campus.id) return;
      if (!dish || (budget && (!Number.isFinite(dish.price) || dish.price > budget * 100))) {
        this.setData({
          drawError: budget
            ? '本次没找到预算内的菜，换个预算试试。'
            : '暂时没抽到合适的菜，可以去食堂目录看看。',
        });
        return;
      }
      const again = this.seen.includes(dish.id);
      this.seen = [dish.id, ...this.seen.filter((id) => id !== dish.id)].slice(0, 12);
      this.setData({
        pick: describeDish(dish),
        again,
        round: this.data.round + 1,
      });
    } catch (e) {
      if (drawId === this.drawId) this.setData({ drawError: e.message });
    } finally {
      if (drawId === this.drawId) this.setData({ rolling: false });
    }
  },
  choosePick() {
    const d = this.data.pick;
    if (!d || this.data.stamp) return;
    this.setData({ stamp: true });
    clearTimeout(this.stampTimer);
    this.stampTimer = setTimeout(() => {
      if (!this.data.ticket || this.data.pick?.id !== d.id) return;
      this.closeTicket();
      detail(d.id);
    }, 320);
  },
});
