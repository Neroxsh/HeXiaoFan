Page({
  scan() { wx.navigateTo({ url: '/pages/submit/index?start=photo' }); },
  history() { wx.navigateTo({ url: '/pages/submissions/index' }); },
  ranking() { wx.navigateTo({ url: '/pages/ranking/index' }); },
  addVenue() { wx.navigateTo({ url: '/pages/submit/index?kind=venue' }); }
});
