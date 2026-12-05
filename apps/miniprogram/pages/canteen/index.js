const { canteens, getDishes } = require('../../services/catalog');
const { getCampus, chooseCampus } = require('../../services/local');

Page({
  data: { campus: null, canteens: [], active: '', query: '', dishes: [], pick: null },

  onShow() {
    const campus = getCampus();
    if (!this.data.campus || this.data.campus.id !== campus.id) {
      this.setData({
        campus,
        canteens: canteens.filter((canteen) => canteen.campusId === campus.id),
        active: '',
        query: '',
        pick: null
      });
    }
    this.refreshMenu();
  },

  refreshMenu() {
    const { campus, active, query } = this.data;
    this.setData({ dishes: getDishes({ campusId: campus.id, canteenId: active, query }) });
  },

  selectCampus() {
    chooseCampus(() => this.onShow());
  },

  search(event) {
    this.setData({ query: event.detail.value, pick: null });
    this.refreshMenu();
  },

  filter(event) {
    this.setData({ active: event.currentTarget.dataset.id, pick: null });
    this.refreshMenu();
  },

  shuffle() {
    const { dishes, pick } = this.data;
    if (!dishes.length) return;
    const options = pick && dishes.length > 1 ? dishes.filter((dish) => dish.id !== pick.id) : dishes;
    this.setData({ pick: options[Math.floor(Math.random() * options.length)] });
  },

  openDish(event) {
    wx.navigateTo({ url: `/pages/dish/index?id=${event.currentTarget.dataset.id}` });
  }
});
