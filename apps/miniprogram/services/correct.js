const community = require('./community');
module.exports = {
  rename(e) {
    const { venue, selected, floor } = this.data;
    const field = e.currentTarget.dataset.field;
    const place = field === 'window' ? selected : { ...venue, floor };
    const label = field === 'floor' ? place.floorLabels?.[floor] || floor : place.displayName || place.name;
    const title = { venue: this.data.shop ? '店铺' : '场所', floor: '楼层', window: '窗口' }[field];
    this.setData({ correction: { title, field, label, place }, newLabel: '', nameError: '', naming: false });
  },
  updateLabel(e) {
    this.setData({ newLabel: e.detail.value, nameError: '' });
  },
  closeName() {
    if (!this.data.naming) this.setData({ correction: null, newLabel: '', nameError: '' });
  },
  async saveName() {
    const { correction, newLabel, naming } = this.data;
    if (!correction || naming) return;
    const { field, place } = correction;
    const label = newLabel.trim();
    if (!label || label === correction.label || label.length > 32)
      return this.setData({ nameError: '请填写不同的新名称，最多 32 字' });
    this.setData({ naming: true, nameError: '' });
    try {
      if (!(await community.call('account')).account) await community.call('login');
      await community.call('submit', {
        kind: 'correction',
        field,
        label,
        campusId: place.campusId,
        venueId: place.venueId || place.id,
        floor: place.floor || place.floors?.[0],
        windowName: place.windowName || '',
      });
      if (this.dead) return;
      this.setData({ correction: null, newLabel: '' });
      wx.showToast({ title: '已提交审核' });
    } catch (e) {
      if (!this.dead) this.setData({ nameError: e.message });
    } finally {
      if (!this.dead) this.setData({ naming: false });
    }
  },
};
