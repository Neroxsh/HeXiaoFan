const { workspace, submit } = require('../../services/workshop');
Page({
  data: {
    campus: {},
    areas: [
      { id: 'window', name: '窗口', art: 'awning', note: '新增、修改、变迁' },
      { id: 'menu', name: '窗口菜单', art: 'tray', note: '添菜、改价、下架' },
      { id: 'place', name: '场所', art: 'pin', note: '食堂、楼层、独立门店' },
    ],
  },
  onUnload(){require('../../services/review-news').stop(this);},
  onHide(){require('../../services/review-news').stop(this);},
  onShow() {
    require('../../services/review-news').watch(this);
    this.setData({ campus: require('../../services/local').getCampus() });
  },
  open(e) {
    workspace(e.currentTarget.dataset.area);
  },
  certify() {
    submit('merchant');
  },
  schools(){require('../../services/local').chooseCampus()},
  history() {
    wx.navigateTo({ url: '/pages/submissions/index' });
  },
  ranking() {
    wx.navigateTo({ url: '/pages/ranking/index' });
  },
});
