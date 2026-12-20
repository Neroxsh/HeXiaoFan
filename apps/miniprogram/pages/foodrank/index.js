const community = require('../../services/community');
const { getCampus } = require('../../services/local');
const { stallArt, yuan } = require('../../services/catalog');
const covers = {
  best: 'felt-cup',
  popular: 'fan-duo',
  budget: 'felt-tray',
  米饭: 'market-rice',
  面食: 'market-noodle',
  小吃: 'market-bun',
  蔬菜: 'market-wok',
  肉蛋鱼: 'market-plate',
  豆制品: 'market-pot',
  水果: 'felt-fruit',
  饮品: 'market-porridge',
};
Page({
  ...require('../../services/glide'),
  data: { kind: 'dish', campus: {}, items: [], boards: [], board: 'best', busy: false, error: '' },
  onShow() {
    const same = this.data.campus.id === getCampus().id && this.loadedKind === this.data.kind;
    if (same && this.version === community.revisionKey() && Date.now() - this.loadedAt < 30000) return;
    return this.load();
  },
  onUnload() {
    this.request = (this.request || 0) + 1;
  },
  async load() {
    const request = (this.request = (this.request || 0) + 1);
    const campus = getCampus(),
      kind = this.data.kind;
    const keep = this.data.campus.id === campus.id && this.loadedKind === kind;
    const version = community.revisionKey();
    this.setData({ campus, busy: true, error: '', ...(keep ? {} : { items: [], boards: [] }) });
    try {
      const res = await community.call('foodRanking', { campusId: campus.id, kind, charts: true });
      if (request !== this.request) return;
      this.loadedKind = kind;
      this.loadedAt = Date.now();
      this.version = version;
      this.boards = res.boards || [{ key: 'best', title: '口碑榜', items: res.items || [] }];
      this.setData({
        boards: this.boards.map(({ key, title }) => ({ key, title, cover: covers[key] || 'felt-bowl' })),
      });
      this.showBoard(this.data.board);
    } catch (e) {
      if (request === this.request) {
        this.loadedAt = 0;
        this.setData({ error: e.message });
      }
    } finally {
      if (request === this.request) this.setData({ busy: false });
    }
  },
  showBoard(key) {
    const group = this.boards.find((x) => x.key === key) || this.boards[0];
    if (!group) return;
    const items = group.items
      .filter((x) => x.count >= 5 && x.score >= 7 && x.score <= 10)
      .map((x) => ({
        ...x,
        toy: stallArt(x.name),
        scoreLabel: Number(x.score).toFixed(1),
        priceLabel: Number.isInteger(x.price) ? '¥' + yuan(x.price) : '',
      }));
    this.setData({
      board: group.key,
      boardTitle: group.title,
      items,
      anchor: 'list' + this.boards.indexOf(group),
      current: this.boards.indexOf(group),
    });
  },
  choose(e) {
    this.showBoard(e.currentTarget.dataset.key);
  },
  turnPage(dir) {
    if (this.data.busy || !this.data.boards.length) return;
    const i = this.data.current + dir;
    if (this.boards[i]) this.showBoard(this.boards[i].key);
  },
  switchKind(e) {
    const kind = e.currentTarget.dataset.kind;
    if (kind === this.data.kind) return;
    this.setData({ kind, board: 'best', current: 0 });
    return this.load();
  },
  open(e) {
    wx.navigateTo({
      url:
        '/pages/dish/index?id=' +
        encodeURIComponent(e.currentTarget.dataset.id) +
        '&kind=' +
        this.data.kind,
    });
  },
});
