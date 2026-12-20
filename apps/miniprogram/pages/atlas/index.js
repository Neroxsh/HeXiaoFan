const { getCampus, list, write } = require('../../services/local');
const { chinaDay } = require('../../services/records');
const { report } = require('../../services/atlas');
const community = require('../../services/community');
Page({
  ...require('../../services/glide'),
  turnPage(direction) {
    this.setData({ mode: direction > 0 ? 'map' : 'month' });
  },
  data: { week: ['一', '二', '三', '四', '五', '六', '日'], r: {}, mode: 'month', month: '', today: '' },
  onLoad(o = {}) {
    this.setData({
      mode: o.mode === 'map' ? 'map' : 'month',
      month: chinaDay().slice(0, 7),
      today: chinaDay(),
    });
  },
  async onShow() {
    const c = getCampus();
    this.setData({ campus: c });
    if(this.lastCampus!==c.id) this.venues = [];
    this.lastCampus=c.id;
    this.render();
    try {
      const rows = await community.venues(c.id);
      if (this.data.campus.id === c.id) {
        this.venues = rows;
        this.render();
      }
    } catch {}
  },
  render() {
    const { campus, month } = this.data;
    this.setData({
      r: report(list('meals'), campus.id, month, this.venues),
      monthName: Number(month.slice(5)) + ' 月',
      year: month.slice(0, 4),
    });
  },
  setMonth(e) {
    this.setData({ month: e.detail.value.slice(0, 7) });
    this.render();
  },
  mode(e) {
    this.setData({ mode: e.currentTarget.dataset.mode });
  },
  open(e) {
    wx.navigateTo({ url: '/pages/menu/index?id=' + encodeURIComponent(e.currentTarget.dataset.id) });
  },
  window(e) {
    wx.navigateTo({
      url: '/pages/dish/index?kind=window&id=' + encodeURIComponent(e.currentTarget.dataset.id),
    });
  },
  day(e) {
    if (write('diary-day', e.currentTarget.dataset.day)) wx.switchTab({ url: '/pages/diary/index' });
  },
});
