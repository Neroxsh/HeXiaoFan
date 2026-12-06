const community = require('../../services/community');
const { campuses } = require('../../services/catalog');
const { getCampus, createId } = require('../../services/local');

const kinds = { menu: '上传菜单', photo: '菜品照片', venue: '新建场所', merchant: '商家认证' };
const floorChoices = ['一楼', '二楼', '三楼', '四楼', '五楼', '地下一楼', '室外'];
const venueKinds = ['食堂', '小吃街'];
const blank = (name = '', price = '') => ({ id: createId(), name, price });
const safeKind = (kind) => Object.prototype.hasOwnProperty.call(kinds, kind) ? kind : 'menu';

Page({
  data: { kind: 'menu', title: '', account: null, campusIndex: 0, venueIndex: 0, floorIndex: 0, venueKindIndex: 0, campusId: '', campusName: '', campusNames: campuses.map((c) => c.name),
    venues: [], venueNames: [], venueId: '', venueName: '', floorChoices, floor: '一楼', venueKinds, venueKind: '食堂',
    windowName: '', contact: '', dishId: '', dishName: '', source: '', fileID: '', rows: [], busy: false, error: '' },
  async onLoad(options) {
    const kind = safeKind(options.kind);
    const campus = getCampus();
    this.setData({ kind, title: kinds[kind], campusId: campus.id, campusName: campus.name, floor: options.floor || '一楼',
      floorIndex: Math.max(0, floorChoices.indexOf(options.floor)), windowName: options.window || '', dishId: options.id || '' });
    await this.selectCampus(campus, options.venue);
    try {
      this.setData({ account: (await community.call('account')).account });
      if (kind === 'photo') {
        const { dish } = await community.call('dish', { id: this.data.dishId });
        this.setData({ dishName: dish?.name || '' });
      }
      if (options.start === 'photo' && this.data.account) await this.pick();
    } catch (error) { this.setData({ error: error.message }); }
  },
  async login() {
    try {
      this.setData({ account: (await community.call('login')).account, error: '' });
      if (['menu', 'photo'].includes(this.data.kind)) await this.pick();
    } catch (error) { this.setData({ error: error.message }); }
  },
  async selectCampus(campus, preferred) {
    const venues = await community.venues(campus.id);
    const venue = this.data.kind === 'venue' ? null : (venues.find((item) => item.id === preferred) || venues[0]);
    this.setData({ campusId: campus.id, campusName: campus.name, campusIndex: campuses.indexOf(campus), venues, venueIndex: venue ? venues.indexOf(venue) : venues.length,
      venueNames: [...venues.map((v) => v.name), '填写新场所'], venueId: venue?.id || '', venueName: venue?.name || '' });
  },
  changeCampus(event) {
    const campus = campuses[Number(event.detail.value)];
    if (campus) return this.selectCampus(campus);
  },
  changeVenue(event) {
    const venue = this.data.venues[Number(event.detail.value)];
    this.setData({ venueIndex: Number(event.detail.value), venueId: venue?.id || '', venueName: venue?.name || '' });
  },
  changeFloor(event) { this.setData({ floorIndex: Number(event.detail.value), floor: floorChoices[Number(event.detail.value)] }); },
  changeVenueKind(event) {
    const venueKind = venueKinds[Number(event.detail.value)];
    this.setData({ venueKind, venueKindIndex: Number(event.detail.value), floor: venueKind === '小吃街' ? '室外' : '一楼', floorIndex: venueKind === '小吃街' ? floorChoices.length - 1 : 0 });
  },
  field(event) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value }); },
  changeRow(event) {
    const { index, field } = event.currentTarget.dataset;
    this.setData({ ['rows[' + index + '].' + field]: event.detail.value });
  },
  addRow() { this.setData({ rows: [...this.data.rows, blank()] }); },
  removeRow(event) { this.setData({ rows: this.data.rows.filter((item) => item.id !== event.currentTarget.dataset.id) }); },
  async pick() {
    if (this.data.busy) return;
    this.setData({ error: '' });
    try {
      const file = await community.choosePhoto();
      if (!file) return;
      this.setData({ source: file.tempFilePath, fileID: '', busy: true, rows: [] });
      const fileID = await community.upload(file);
      this.setData({ fileID });
      if (this.data.kind === 'menu') {
        const { rows } = await community.call('recognize', { fileID });
        this.setData({ rows: rows.length ? rows.map((item) => blank(item.name, item.price)) : [blank()],
          error: rows.length ? '' : '未识别到菜品，可补录或重拍' });
      }
    } catch (error) {
      const manual = this.data.kind === 'menu' && this.data.fileID && !this.data.rows.length;
      this.setData({ error: error.message, ...(manual ? { rows: [blank()] } : {}) });
    } finally { this.setData({ busy: false }); }
  },
  async submit() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    const { kind, campusId, venueId, venueName, venueKind, floor, windowName, contact, dishId, fileID, rows } = this.data;
    try {
      const { id } = await community.call('submit', { kind, campusId, venueId, venueName, venueKind, floor, windowName, contact, dishId, fileID, rows });
      wx.showToast({ title: '已提交审核', icon: 'success' });
      wx.redirectTo({ url: '/pages/submissions/index?id=' + encodeURIComponent(id) });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  }
});
