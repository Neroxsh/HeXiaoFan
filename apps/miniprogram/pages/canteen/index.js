const { describeDish } = require('../../services/catalog');
const { getCampus, chooseCampus } = require('../../services/local');
const community = require('../../services/community');

Page({
  data: { campus: {}, venues: [], query: '', hasQuery: false, dishes: [], next: null, loading: false, error: '' },
  async onShow() {
    const campus = getCampus();
    this.setData({ campus });
    const venues = await community.venues(campus.id);
    if (this.data.campus.id === campus.id) this.setData({ venues });
  },
  selectCampus() {
    chooseCampus(() => { this.search({ detail: { value: '' } }); this.onShow(); });
  },
  search(event) {
    const query = event.detail.value;
    clearTimeout(this.timer);
    this.request = (this.request || 0) + 1;
    this.setData({ query, hasQuery: Boolean(query.trim()), dishes: [], next: null, error: '', loading: Boolean(query.trim()) });
    if (query.trim()) this.timer = setTimeout(() => this.loadDishes(false), 260);
  },
  async loadDishes(append) {
    const request = this.request;
    const { campus, query, next, dishes } = this.data;
    try {
      const result = await community.call('dishes', { campusId: campus.id, query, after: append ? next : null });
      if (request === this.request) this.setData({ dishes: [...(append ? dishes : []), ...result.items.map(describeDish)], next: result.next, loading: false });
    } catch (error) {
      if (request === this.request) this.setData({ error: error.message, loading: false });
    }
  },
  more() { if (!this.data.loading && this.data.next) { this.setData({ loading: true }); return this.loadDishes(true); } },
  openVenue(event) {
    wx.navigateTo({ url: '/pages/menu/index?id=' + encodeURIComponent(event.currentTarget.dataset.id) });
  },
  openDish(event) {
    const dish = this.data.dishes.find((item) => item.id === event.currentTarget.dataset.id);
    if (dish) community.rememberDish(dish);
    wx.navigateTo({ url: '/pages/dish/index?id=' + encodeURIComponent(event.currentTarget.dataset.id) });
  },
  async shuffle() {
    try {
      const result = await community.call('random', { campusId: this.data.campus.id });
      if (!result.dish) return wx.showToast({ title: '这个校区还没有菜品', icon: 'none' });
      community.rememberDish(describeDish(result.dish));
      wx.navigateTo({ url: '/pages/dish/index?id=' + encodeURIComponent(result.dish.id) });
    } catch (error) { wx.showToast({ title: error.message, icon: 'none' }); }
  },
  uploadPhoto(event) {
    wx.navigateTo({ url: '/pages/submit/index?kind=photo&start=photo&id=' + encodeURIComponent(event.currentTarget.dataset.id) });
  }
});
