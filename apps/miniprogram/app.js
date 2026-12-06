App({
  onLaunch() {
    try { if (wx.cloud) wx.cloud.init({ traceUser: false }); } catch {}
  }
});
