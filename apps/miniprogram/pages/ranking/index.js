const community = require('../../services/community');
const { getCampus } = require('../../services/local');

Page({
  data: { list: [], error: '', campus: {} },
  async onShow() {
    const campus = getCampus();
    this.setData({ campus, error: '' });
    try { this.setData({ list: await community.call('ranking', { campusId: campus.id }) }); }
    catch (error) { this.setData({ error: error.message }); }
  }
});
