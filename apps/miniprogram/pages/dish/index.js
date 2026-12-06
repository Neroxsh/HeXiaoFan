const { describeDish } = require('../../services/catalog');
const { read, list, write, toggleFavorite } = require('../../services/local');
const community = require('../../services/community');

Page({
  data: { dish: null, saved: false, loading: true },
  async onLoad({ id }) {
    const cached = read('recent-dish', null);
    if (cached?.id === id) this.setData({ dish: cached, saved: list('favorites').includes(id) });
    try {
      const result = await community.call('dish', { id });
      if (result.dish) this.setData({ dish: describeDish(result.dish), saved: list('favorites').includes(id) });
    } catch {}
    this.setData({ loading: false });
  },
  favorite() {
    const { dish } = this.data;
    if (!dish || !toggleFavorite(dish.id)) return;
    const saved = list('favorites').includes(dish.id);
    const details = list('favorite-details').filter((item) => item.id !== dish.id);
    write('favorite-details', saved ? [...details, dish] : details);
    this.setData({ saved });
  },
  logMeal() {
    community.rememberDish(this.data.dish);
    wx.navigateTo({ url: '/pages/meal/index?dishId=' + encodeURIComponent(this.data.dish.id) });
  },
  uploadPhoto() {
    wx.navigateTo({ url: '/pages/submit/index?kind=photo&start=photo&id=' + encodeURIComponent(this.data.dish.id) });
  }
});
