const community = require('../../services/community');
const labels = { menu: '菜单', venue: '新场所', photo: '菜品照片', merchant: '商家认证' };
const statusNames = { pending: '待审核', approved: '已通过', rejected: '未通过' };

Page({
  data: { queue: false, title: '', items: [], detail: null, next: null, error: '', note: '', busy: false },
  onLoad({ queue, id }) {
    const admin = queue === '1';
    this.setData({ queue: admin, title: admin ? '审核' : '上传历史' });
    this.startId = id || '';
  },
  onShow() { return this.load(); },
  async load(append = false) {
    if (this.data.busy) return;
    this.setData({ busy: true, error: '' });
    try {
      const result = await community.call(this.data.queue ? 'queue' : 'history', { after: append ? this.data.next : null, id: this.startId });
      const items = result.items.map((entry) => ({
        ...entry, type: labels[entry.kind], statusName: statusNames[entry.status], date: new Date(entry.createdAt + 28800000).toISOString().slice(0, 10)
      }));
      if (this.startId) this.setData({ detail: items.find((item) => item.id === this.startId) || null });
      this.startId = '';
      this.setData({ items: [...(append ? this.data.items : []), ...items], next: result.next });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
  more() { if (this.data.next) return this.load(true); },
  async login() {
    try { await community.call('login'); await this.load(); }
    catch (error) { this.setData({ error: error.message }); }
  },
  open(event) { this.setData({ detail: this.data.items.find((item) => item.id === event.currentTarget.dataset.id), note: '' }); },
  close() { this.setData({ detail: null, note: '' }); },
  input(event) { this.setData({ note: event.detail.value }); },
  async review(event) {
    if (this.data.busy) return;
    const { detail, note } = this.data;
    this.setData({ busy: true, error: '' });
    try {
      await community.call('review', { id: detail.id, verdict: event.currentTarget.dataset.verdict, note });
      this.close();
      wx.showToast({ title: '审核已保存', icon: 'success' });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
    if (!this.data.detail) await this.load();
  }
});
