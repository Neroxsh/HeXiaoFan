const { getCampus, chooseCampus, write, list } = require('../../services/local');
const community = require('../../services/community');

Page({
  data: { campus: {}, account: null, favorites: [], error: '', preview: false },
  async onShow() {
    this.setData({ campus: getCampus(), favorites: list('favorite-details'), preview: Boolean(wx.preview) });
    try { this.setData({ account: (await community.call('account')).account, error: '' }); }
    catch { this.setData({ account: null }); }
  },
  async login() {
    try { this.setData({ account: (await community.call('login')).account, error: '' }); }
    catch (error) { this.setData({ error: error.message }); }
  },
  chooseRole() {
    if (!wx.preview) return;
    wx.showActionSheet({ itemList: ['学生', '商家', '管理员'], success: ({ tapIndex }) => {
      write('preview-role', ['student', 'merchant', 'admin'][tapIndex]);
      this.login();
    } });
  },
  selectCampus() { chooseCampus(() => this.onShow()); },
  history() { wx.navigateTo({ url: '/pages/submissions/index' }); },
  review() { wx.navigateTo({ url: '/pages/submissions/index?queue=1' }); },
  apply() { wx.navigateTo({ url: '/pages/submit/index?kind=merchant' }); },
  merchantMenu() { wx.navigateTo({ url: '/pages/submit/index?start=photo&venue=' + encodeURIComponent(this.data.account.venueId || '') + '&floor=' + encodeURIComponent(this.data.account.floor || '') + '&window=' + encodeURIComponent(this.data.account.windowName || '') }); },
  openDish(event) {
    const dish = this.data.favorites.find((item) => item.id === event.currentTarget.dataset.id);
    if (dish) community.rememberDish(dish);
    wx.navigateTo({ url: '/pages/dish/index?id=' + encodeURIComponent(event.currentTarget.dataset.id) });
  }
});
