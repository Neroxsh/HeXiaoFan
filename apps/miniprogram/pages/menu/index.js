const { describeDish } = require('../../services/catalog');
const { getCampus } = require('../../services/local');
const community = require('../../services/community');

Page({
  data: { venue: {}, floor: '', window: '', windows: [], dishes: [], next: null, loading: false, ready: false, error: '' },
  async onLoad({ id }) {
    const venues = await community.venues(getCampus().id);
    const venue = venues.find((item) => item.id === id);
    if (!venue) return this.setData({ ready: true, error: '餐厅暂不可查看' });
    this.setData({ venue, floor: venue.floors[0] || '一楼', ready: true });
    return this.load();
  },
  async load(append = false) {
    const { floor, window, venue, next, dishes } = this.data;
    const request = (this.request || 0) + 1;
    this.request = request;
    this.setData({ loading: true, error: '', dishes: append ? dishes : [] });
    try {
      const result = await community.call('dishes', { campusId: venue.campusId, venueId: venue.id, floor, window, after: append ? next : null });
      if (request !== this.request) return;
      this.setData({ dishes: [...(append ? dishes : []), ...result.items.map(describeDish)], next: result.next,
        windows: result.windows || [], loading: false });
    } catch (error) {
      if (request === this.request) this.setData({ next: null, loading: false, error: error.message });
    }
  },
  changeFloor(event) { this.setData({ floor: event.currentTarget.dataset.floor, window: '' }); return this.load(); },
  changeWindow(event) { this.setData({ window: event.currentTarget.dataset.window }); return this.load(); },
  more() { if (this.data.next && !this.data.loading) return this.load(true); },
  onReachBottom() { this.more(); },
  submit() {
    const { venue, floor, window } = this.data;
    wx.navigateTo({ url: '/pages/submit/index?venue=' + encodeURIComponent(venue.id) + '&floor=' + encodeURIComponent(floor) + '&window=' + encodeURIComponent(window) });
  },
  openDish(event) {
    const dish = this.data.dishes.find((item) => item.id === event.currentTarget.dataset.id);
    if (dish) community.rememberDish(dish);
    wx.navigateTo({ url: '/pages/dish/index?id=' + encodeURIComponent(event.currentTarget.dataset.id) });
  },
  uploadPhoto(event) {
    wx.navigateTo({ url: '/pages/submit/index?kind=photo&start=photo&id=' + encodeURIComponent(event.currentTarget.dataset.id) });
  }
});
