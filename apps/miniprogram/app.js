const config = require('./services/config');
App({
  globalData:{},
  onLaunch(){
    if(wx.cloud)wx.cloud.init({env:config.envId,traceUser:false});
  }
});
