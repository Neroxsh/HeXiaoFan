const { findDish } = require('../../services/catalog');
const { getCampus, list, toggleFavorite } = require('../../services/local');

Page({
  data: { dish: null, saved: false },

  onLoad(options) {
    const dish = findDish(options.id);
    if (dish && (dish.campusId === getCampus().id || list('favorites').includes(dish.id))) {
      this.setData({ dish, saved: list('favorites').includes(dish.id) });
    }
  },

  favorite() {
    const { dish } = this.data;
    if (dish && toggleFavorite(dish.id)) {
      this.setData({ saved: list('favorites').includes(dish.id) });
    }
  },

  logMeal() {
    wx.navigateTo({ url: `/pages/meal/index?dishId=${this.data.dish.id}` });
  }
});
