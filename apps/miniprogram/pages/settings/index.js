const community = require('../../services/community');
const { getCampus } = require('../../services/local');
const { chinaDay } = require('../../services/records');
Page({
  data: { campus: {}, history: [], busy: false, ready: false, error: '', today: chinaDay() },
  onLoad() {
    this.setData({ campus: getCampus() });
    return this.load();
  },
  async load() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const campusId = this.data.campus.id;
      const [{ value, history }, venues] = await Promise.all([
        community.call('adminSettings', { campusId }),
        community.venues(campusId),
      ]);
      this.venues = [{ id: '', name: '不置顶' }, ...venues];
      this.setData({
        entries: [],
        after: null,
        historyReady: false,
        version: value.version,
        ready: true,
        places: this.venues.map((v) => v.name),
        history: history.map((h) => ({
          ...h,
          date: new Date(h.createdAt + 28800000).toISOString().slice(0, 16).replace('T', ' '),
        })),
      });
      this.fill(value);
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  fill(v) {
    this.setData({
      notice: v.notice,
      until: v.until,
      pinIndex: Math.max(
        0,
        this.venues.findIndex((p) => p.id === v.pin)
      ),
      keywords: v.keywords.join('、'),
    });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  clearDate() {
    this.setData({ until: '' });
  },
  restore(e) {
    this.fill(this.data.history[e.currentTarget.dataset.index].value);
    wx.pageScrollTo({ scrollTop: 0 });
    wx.showToast({ title: '已填入，确认后再保存', icon: 'none' });
  },
  async changes() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const names = {
        addWindow: '添加窗口',
        addDish: '添加菜品',
        archiveWindow: '下架窗口',
        windowChange:'窗口变迁',
        archiveDish: '下架菜品',
        homeChange: '首页配置',
        correction: '更正名称',
        menu: '菜单变更',
      };
      const r = await community.call('adminHistory', {
        campusId: this.data.campus.id,
        after: this.data.after || null,
      });
      const entries = r.items.map((row) => ({
        ...row,
        title: names[row.action] || '变更',
        time: new Date(row.date + 28800000).toISOString().slice(0, 16).replace('T', ' '),
      }));
      this.setData({
        entries: [...(this.data.entries || []), ...entries],
        after: r.next,
        historyReady: true,
      });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  inspect(e) {
    if (e.currentTarget.dataset.ref)
      wx.navigateTo({
        url: '/pages/submissions/index?queue=1&id=' + encodeURIComponent(e.currentTarget.dataset.ref),
      });
  },
  confirm() {
    if (this.data.busy || !this.data.ready) return;
    wx.showModal({
      title: '保存到' + this.data.campus.name + '？',
      content: '该校区的同学下次打开首页时会看到更新。',
      success: (r) => {
        if (r.confirm) this.save();
      },
    });
  },
  async save() {
    if (this.data.busy) return;
    const { campus, notice, until, pinIndex, keywords, version } = this.data;
    const value = {
      notice: notice.trim(),
      until,
      pin: this.venues[pinIndex].id,
      keywords: keywords.split(/[、，,\s]+/).filter(Boolean),
    };
    this.setData({ busy: true, error: '' });
    try {
      await community.call('saveSettings', { campusId: campus.id, version, value });
      wx.showToast({ title: '首页已更新' });
      this.setData({ busy: false });
      await this.load();
    } catch (e) {
      this.setData({ error: e.message, busy: false });
    }
  },
});
