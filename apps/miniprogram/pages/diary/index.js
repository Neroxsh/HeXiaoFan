const { chinaDay, summarize } = require('../../services/records');
const { list } = require('../../services/local');

Page({
  data: { day: '', today: '', summary: {} },

  onShow() {
    const today = chinaDay();
    const day = this.selectedDay || today;
    this.setData({ today, day, summary: summarize(list('meals'), day) });
  },

  changeDay(event) {
    this.selectedDay = event.detail.value;
    this.onShow();
  },

  addMeal() {
    wx.navigateTo({ url: `/pages/meal/index?day=${this.data.day}` });
  },

  editMeal(event) {
    wx.navigateTo({ url: `/pages/meal/index?id=${event.currentTarget.dataset.id}` });
  }
});
