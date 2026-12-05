const { findDish } = require('../../services/catalog');
const { getCampus, chooseCampus, list } = require('../../services/local');

Page({
  data: { campus: null, favorites: [] },

  onShow() {
    this.setData({ campus: getCampus(), favorites: list('favorites').map(findDish).filter(Boolean) });
  },

  selectCampus() {
    chooseCampus(() => this.onShow());
  },

  openDish(event) {
    wx.navigateTo({ url: `/pages/dish/index?id=${event.currentTarget.dataset.id}` });
  }
});
