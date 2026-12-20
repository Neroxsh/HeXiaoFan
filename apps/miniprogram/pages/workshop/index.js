const { getCampus, write } = require('../../services/local');
const { campuses } = require('../../services/catalog');
const { decodeRoute } = require('../../services/route');
const community = require('../../services/community');
const { submit } = require('../../services/workshop');
const { standalone } = require('../../services/venue-types');
const areas = { window: '窗口', menu: '窗口菜单', place: '场所' };
Page({
  data: {
    places: [],
    windows: [],
    busy: true,
    area: 'window',
    error: '',
    floor: '',
    selected: null,
    ops: [
      { id: 'replace', name: '换店' },
      { id: 'move', name: '迁址' },
      { id: 'close', name: '停业' },
    ],
  },
  onLoad(o = {}) {
    this.start = o;
    const campus = getCampus();
    const area = Object.prototype.hasOwnProperty.call(areas, o.area) ? o.area : 'window';
    this.setData({ campus, area, title: areas[area] });
    return this.load();
  },
  onUnload() {
    this.req++;
    this.dead = true;
  },
  async load() {
    const { campus, area } = this.data;
    this.setData({ busy: true, error: '' });
    try {
      const rows = await community.venues(campus.id);
      if (this.dead) return;
      const places = rows
        .filter((v) => area !== 'window' || !standalone(v.kind))
        .map((v) => ({
          ...v,
          art: require('../../services/catalog').venueArt(v),
          label: v.displayName || v.name,
        }));
      const targets = places.filter((v) => !standalone(v.kind));
      this.setData({ places, targets });
      if (!places.length) return this.setData({ busy: false });
      const initial = places.find((x) => x.id === this.start.venue) || places[0];
      return this.choosePlace(initial, decodeRoute(this.start.floor), this.start.id);
    } catch (e) {
      this.setData({ busy: false, error: e.message });
    }
  },
  choosePlace(venue, preferred = '', wanted = '') {
    const floor = venue.floors.includes(preferred) ? preferred : venue.floors[0] || '';
    this.setData({
      venue,
      idx: this.data.places.findIndex((v) => v.id === venue.id),
      floor,
      shop: standalone(venue.kind),
      windows: [],
      selected: null,
      changing: false,
      next: null,
      error: '',
      busy: false,
    });
    if (this.data.area !== 'place') return this.loadWindows(false, wanted);
  },
  changePlace(e) {
    const v = this.data.places[Number(e.detail.value)];
    if (v && !this.data.saving) return this.choosePlace(v);
  },
  changeFloor(e) {
    const f = e.currentTarget.dataset.floor;
    if (f !== this.data.floor && !this.data.saving) return this.choosePlace(this.data.venue, f);
  },
  more() {
    return this.loadWindows(true);
  },
  retry() {
    return this.data.venue ? this.loadWindows(!!this.data.next) : this.load();
  },
  async loadWindows(append = false, wanted = '') {
    const { campus, venue, floor, next, windows } = this.data;
    const n = (this.req = (this.req || 0) + 1);
    this.setData({ busy: true, error: '' });
    try {
      const r = await community.call('windowCatalog', {
        campusId: campus.id,
        venueId: venue.id,
        floor,
        after: append ? next : null,
      });
      if (this.req !== n) return;
      const rows = [
        ...(append ? windows : []),
        ...r.items.map((item) => ({
          ...item,
          toy: this.data.shop ? venue.art : require('../../services/catalog').stallArt(item.name),
        })),
      ];
      let selected = rows.find((w) => w.id === wanted);
      if (wanted && !selected) {
        const w = (await community.call('windowInfo', { id: wanted })).window;
        if (this.req !== n) return;
        if (w && w.venueId === venue.id && w.campusId === campus.id && w.floor === floor) selected = w;
      }
      this.setData({ windows: rows, next: r.next || null, selected: selected || null });
    } catch (e) {
      if (this.req === n) this.setData({ error: e.message });
    } finally {
      if (this.req === n) this.setData({ busy: false });
    }
  },
  add(e) {
    submit(e.currentTarget.dataset.kind, this.data.venue, this.data.floor);
  },
  select(e) {
    const { windows, area, venue, floor } = this.data;
    const item = windows.find((w) => w.id === e.currentTarget.dataset.id);
    if (!item) return;
    if (area === 'menu') return submit('menu', venue, floor, item);
    this.setData({ selected: item, changing: false, error: '' });
  },
  reset() {
    if (!this.data.saving) this.setData({ selected: null, changing: false, error: '' });
  },
  ...require('../../services/correct'),
  stay() {},
  photo() {
    const { venue, floor, selected } = this.data;
    submit('windowPhoto', venue, floor, selected || { id: venue.windowId, windowName: venue.name });
  },
  change() {
    const { selected, venue, targets, floor, changing } = this.data;
    this.setData({
      changing: !changing,
      op: 'replace',
      target: venue,
      targetIndex: targets.findIndex((x) => x.id === venue.id),
      toFloor: floor,
      toName: '',
      remark: '',
      error: '',
    });
  },
  type(e) {
    const op = e.currentTarget.dataset.op;
    if (op !== this.data.op && !this.data.saving)
      this.setData({ op, toName: op === 'move' ? this.data.selected.name : '', error: '' });
  },
  destination(e) {
    const i = Number(e.detail.value),
      target = this.data.targets[i];
    if (target) this.setData({ target, targetIndex: i, toFloor: target.floors[0] });
  },
  level(e) {
    this.setData({ toFloor: e.currentTarget.dataset.floor });
  },
  field(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  async send() {
    const { saving, op, selected, campus, target, toName, toFloor, remark } = this.data;
    if (saving || !selected) return;
    if (op !== 'close' && !toName.trim()) return this.setData({ error: '请填写变更后的窗口名称' });
    if (op === 'replace' && toName.trim() === selected.name)
      return this.setData({ error: '请填写新店名称' });
    this.setData({ saving: true, error: '' });
    try {
      if (!(await community.call('account')).account) await community.call('login');
      const { id } = await community.call('submit', {
        kind: 'windowChange',
        campusId: campus.id,
        from: selected.id,
        op,
        toVenue: target.id,
        toFloor,
        toName,
        remark,
      });
      if (this.dead) return;
      write('notice-' + campus.id, id);
      wx.redirectTo({ url: '/pages/submissions/index?id=' + encodeURIComponent(id) });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      if (!this.dead) this.setData({ saving: false });
    }
  },
});
