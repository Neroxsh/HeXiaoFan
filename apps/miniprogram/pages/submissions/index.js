const community = require('../../services/community');
const { campuses } = require('../../services/catalog');
const { createId, getCampus } = require('../../services/local');
const labels = {
  correction: '名称纠错',
  report: '评价举报',
  menu: '菜单',
  venue: '新增场所 / 门店',
  floor: '新增楼层',
  window: '新增窗口',
  windowEdit: '修改窗口',
  windowChange: '窗口变迁',
  photo: '菜品照片',
  merchant: '工作人员认证',
  rating: '评价',
  activity: '活动预告',
  windowPhoto: '窗口主图',
};
const statusNames = { pending: '待审核', processing: '入库中', approved: '已通过', rejected: '已退回' };
const floors = ['一楼', '二楼', '三楼', '四楼', '五楼', '地下一楼', '室外'];
const filters = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待审核' },
  { value: 'processing', label: '入库中' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已退回' },
];
const fmt = (e) => ({
  ...e,
  type: labels[e.kind],
  statusName: statusNames[e.status],
  date: new Date(e.createdAt + 28800000).toISOString().slice(0, 10),
});
Page({
  data: {
    queue: false,
    title: '',
    items: [],
    detail: null,
    next: null,
    error: '',
    note: '',
    busy: false,
    filter: 'all',
    filters,
    draft: null,
    progress: '',
    floors,
    campusNames: [],
    campusIndex: 0,
    floorIndex: 0,
    venueNames: [],
    venueIndex: 0,
    dishQuery: '',
    dishMatches: [],
    replacementPhoto: '',
  },
  onLoad({ queue, id }) {
    getCampus();
    this.setData({campusNames:campuses.map(c=>c.school+' · '+c.name)});
    const admin = queue === '1';
    this.setData({
      queue: admin,
      title: admin ? '审核中心' : '我的投稿',
      filter: admin ? 'pending' : 'all',
    });
    this.startId = id || '';
  },
  onShow() {
    if (!this.data.detail) return this.load();
  },
  async load(append = false) {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const result = await community.call(this.data.queue ? 'queue' : 'history', {
        status: this.data.filter,
        after: append ? this.data.next : null,
        id: this.startId,
      });
      const items = result.items.map(fmt);
      if (this.startId) {
        const e = items.find((x) => x.id === this.startId);
        if (e) this.showDetail(e);
        this.startId = '';
      }
      this.setData({ items: [...(append ? this.data.items : []), ...items], next: result.next });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  changeFilter(e) {
    if (this.data.busy) return;
    this.setData({ filter: e.currentTarget.dataset.status, items: [], next: null, detail: null });
    this.load();
  },
  more() {
    if (this.data.next) return this.load(true);
  },
  async login() {
    try {
      await community.call('login');
      await this.load();
    } catch (e) {
      this.setData({ error: e.message });
    }
  },
  open(e) {
    const item = this.data.items.find((x) => x.id === e.currentTarget.dataset.id);
    if (item) this.showDetail(item);
  },
  async impact(id) {
    try {
      const result = await community.call('impact', { id });
      if (this.data.detail?.id !== id) return;
      const { yuan } = require('../../services/catalog');
      const changes = result.changes.map((d) => ({
        ...d,
        oldPrice: d.previous === null ? '' : '¥' + yuan(d.previous),
        newPrice: d.price === null ? '' : '¥' + yuan(d.price),
      }));
      this.setData({
        impact: {
          ...result,
          changes,
          added: changes.filter((d) => d.type === '新增').length,
          edited: changes.filter((d) => d.type === '更新').length,
        },
      });
    } catch (e) {
      if (this.data.detail?.id === id) this.setData({ impactError: e.message });
    }
  },
  showWindow() {
    if (this.data.impact?.windowId)
      wx.navigateTo({
        url: '/pages/dish/index?kind=window&id=' + encodeURIComponent(this.data.impact.windowId),
      });
  },
  showDetail(e) {
    this.setData({
      impact: null,
      impactError: '',
      reviewDate: e.reviewedAt ? new Date(e.reviewedAt + 28800000).toISOString().slice(0, 10) : '',
    });
    if (
      !this.data.queue &&
      e.status === 'approved' &&
      ['menu', 'windowPhoto', 'photo', 'window', 'windowEdit'].includes(e.kind)
    )
      this.impact(e.id);
    const draft = {
      campusId: e.campusId,
      venueName: e.venueName || '',
      venueKind: e.venueKind || '食堂',
      floor: e.floor || '一楼',
      windowName: e.windowName || '',
      dishId: e.dishId || '',
      activityTitle: e.activityTitle || '',
      activityBody: e.activityBody || '',
      remark: e.remark || '',
      deletedIds: e.deletedIds || [],
      rows: (e.rows || []).map((r) => ({
        id: createId(),
        dishId: r.dishId || '',
        name: r.name,
        price:
          r.price === null
            ? ''
            : typeof r.price === 'number'
              ? String(r.price / 100)
              : String(r.price || ''),
      })),
    };
    this.setData({
      detail: e,
      draft,
      note: e.note || '',
      error: '',
      progress: '',
      dishQuery: '',
      dishMatches: [],
      replacementPhoto: '',
      campusIndex: Math.max(
        0,
        campuses.findIndex((c) => c.id === draft.campusId)
      ),
      floorIndex: Math.max(0, floors.indexOf(draft.floor)),
    });
    if (this.data.queue && e.status === 'pending') this.loadVenues();
  },
  async loadVenues() {
    try {
      const v = await community.venues(this.data.draft.campusId);
      const names = [...v.map((x) => x.name), '其他（手动填写）'];
      const i = names.indexOf(this.data.draft.venueName);
      this.setData({ venueNames: names, venueIndex: i < 0 ? names.length - 1 : i });
    } catch {}
  },
  changeCampus(e) {
    const i = Number(e.detail.value);
    this.setData({ campusIndex: i, 'draft.campusId': campuses[i].id, 'draft.venueName': '' });
    this.loadVenues();
  },
  changeFloor(e) {
    const i = Number(e.detail.value);
    this.setData({ floorIndex: i, 'draft.floor': floors[i] });
  },
  changeVenue(e) {
    const i = Number(e.detail.value);
    this.setData({
      venueIndex: i,
      'draft.venueName': i === this.data.venueNames.length - 1 ? '' : this.data.venueNames[i],
    });
  },
  async findDish(e) {
    const query = e.detail.value;
    this.setData({ dishQuery: query, dishMatches: [] });
    const seq = (this.dishSeq || 0) + 1;
    this.dishSeq = seq;
    if (!query.trim()) return;
    try {
      const r = await community.call('dishes', { campusId: this.data.draft.campusId, query });
      if (seq === this.dishSeq) this.setData({ dishMatches: r.items });
    } catch (err) {
      if (seq === this.dishSeq) this.setData({ error: err.message });
    }
  },
  chooseDish(e) {
    const d = this.data.dishMatches.find((r) => r.id === e.currentTarget.dataset.id);
    if (d) this.setData({ 'draft.dishId': d.id, dishQuery: d.name, dishMatches: [] });
  },
  async replacePhoto() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const f = await community.choosePhoto(this.data.detail.kind);
      if (!f) return;
      const fileID = await community.upload(
        f,
        ['window', 'windowEdit'].includes(this.data.detail.kind) ? 'windowPhoto' : this.data.detail.kind
      );
      this.setData({ 'draft.replacementFileID': fileID, replacementPhoto: f.tempFilePath });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  field(e) {
    this.setData({ ['draft.' + e.currentTarget.dataset.field]: e.detail.value });
  },
  rowField(e) {
    const { index, field } = e.currentTarget.dataset;
    this.setData({ ['draft.rows[' + index + '].' + field]: e.detail.value });
  },
  importList(){
    const id=this.data.detail?.id;
    wx.getClipboardData({success:({data})=>{
      if(!id||this.data.detail?.id!==id||!this.data.queue||this.data.busy)return;
      const old=this.data.draft.rows, seen=new Set(old.map(r=>r.name.trim()));
      const rows=require('../../services/menu-text').parseTextMenu(data).filter(r=>!seen.has(r.name));
      if(!rows.length||old.length+rows.length>300)return wx.showToast({title:rows.length?'最多 300 项':'没有可添加的新菜品',icon:'none'});
      this.setData({'draft.rows':[...old,...rows.map(r=>({...r,id:createId()}))]});
    }});
  },
  addRow() {
    if (this.data.draft.rows.length >= 300)
      return wx.showToast({ title: '单份菜单最多300项', icon: 'none' });
    this.setData({ 'draft.rows': [...this.data.draft.rows, { id: createId(), name: '', price: '' }] });
  },
  removeRow(e) {
    const item = this.data.draft.rows.find((r) => r.id === e.currentTarget.dataset.id);
    this.setData({
      'draft.rows': this.data.draft.rows.filter((r) => r.id !== e.currentTarget.dataset.id),
      'draft.deletedIds': item?.dishId
        ? [...new Set([...(this.data.draft.deletedIds || []), item.dishId])]
        : this.data.draft.deletedIds,
    });
  },
  cancelDeletions() {
    this.setData({ 'draft.deletedIds': [] });
  },
  close() {
    if (this.data.busy) return;
    this.setData({ detail: null, draft: null, note: '', progress: '', error: '' });
    this.load();
  },
  input(e) {
    this.setData({ note: e.detail.value });
  },
  previewCover() {
    wx.previewImage({ urls: [this.data.detail.coverPreview] });
  },
  coverError() {
    this.setData({ 'detail.coverPreview': '' });
  },
  preview() {
    const url = this.data.replacementPhoto || this.data.detail?.photo;
    if (url) wx.previewImage({ urls: [url] });
  },
  async review(e) {
    if (this.data.busy) return;
    const verdict = e.currentTarget.dataset.verdict,
      { detail, draft, note } = this.data;
    if (!detail) return;
    if (
      verdict === 'approved' &&
      detail.status === 'pending' &&
      detail.coverFileID &&
      !this.data.replacementPhoto &&
      !detail.coverPreview
    )
      return this.setData({ error: '请确认封面后再通过' });
    this.setData({ busy: true, error: '', progress: '正在保存…' });
    let succeeded = false;
    try {
      let res = await community.call('review', {
        id: detail.id,
        revision: detail.revision,
        verdict,
        note,
        resume: detail.status === 'processing',
        edits:
          detail.status === 'pending' &&
          verdict === 'approved' &&
          !['rating', 'windowChange'].includes(detail.kind)
            ? draft
            : undefined,
      });
      let n = 0;
      while (res.more && n++ < 40) {
        this.setData({
          progress: `入库 ${res.processed}/${res.total}`,
          'detail.status': 'processing',
          'detail.statusName': '入库中',
        });
        res = await community.call('review', { id: detail.id, verdict: 'approved', resume: true });
      }
      if (res.more) throw Error('尚未全部入库，可继续处理');
      succeeded = true;
      wx.showToast({ title: '审核已保存', icon: 'success' });
    } catch (err) {
      this.setData({ error: err.message, progress: '' });
      try {
        const r = await community.call('queue', { id: detail.id, status: 'all' });
        if (r.items[0]?.status === 'processing')
          this.setData({ 'detail.status': 'processing', 'detail.statusName': '入库中' });
      } catch {}
    } finally {
      this.setData({ busy: false });
    }
    if (succeeded) {
      this.setData({ detail: null, draft: null, filter: this.data.filter==='processing'?'pending':this.data.filter, items: [], next: null, progress: '' });
      await this.load();
    }
  },
});
