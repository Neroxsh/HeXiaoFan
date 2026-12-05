const { getCampus, list, write, createId } = require('../../services/local');

const kinds = ['补充菜品', '修正价格', '更新窗口信息'];

Page({
  data: { kinds, kindIndex: 0, campus: null, drafts: [], form: null, error: '' },

  onShow() {
    const campus = getCampus();
    if (this.data.campus && this.data.campus.id !== campus.id) this.close();
    this.setData({ campus, drafts: list('drafts').filter((draft) => draft.campusId === campus.id).reverse() });
  },

  open(event) {
    const existing = this.data.drafts.find((draft) => draft.id === event.currentTarget.dataset.id);
    const form = existing || { id: '', kind: kinds[0], location: '', details: '' };
    this.setData({ form, kindIndex: kinds.indexOf(form.kind), error: '' });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  close() {
    this.setData({ form: null, error: '' });
  },

  chooseKind(event) {
    const index = Number(event.detail.value);
    this.setData({ kindIndex: index, 'form.kind': kinds[index], error: '' });
  },

  input(event) {
    this.setData({ [`form.${event.currentTarget.dataset.field}`]: event.detail.value, error: '' });
  },

  save() {
    const { form, campus } = this.data;
    const location = form.location.trim();
    const details = form.details.trim();
    if (!location || !details) {
      this.setData({ error: '请填写窗口位置和要补充的内容。' });
      return;
    }
    const drafts = list('drafts');
    const draft = { id: form.id || createId(), campusId: campus.id, kind: form.kind, location, details };
    const updated = form.id ? drafts.map((item) => item.id === form.id ? draft : item) : [...drafts, draft];
    if (write('drafts', updated)) {
      this.close();
      this.onShow();
      wx.showToast({ title: '草稿已保存', icon: 'success' });
    }
  },

  remove() {
    const { id } = this.data.form;
    wx.showModal({
      title: '删除这份草稿？',
      content: '删除后无法恢复。',
      confirmText: '删除',
      confirmColor: '#A33229',
      success: ({ confirm }) => {
        if (confirm && write('drafts', list('drafts').filter((draft) => draft.id !== id))) {
          this.close();
          this.onShow();
        }
      }
    });
  }
});
