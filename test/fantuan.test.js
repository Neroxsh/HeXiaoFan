const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../apps/miniprogram/services/community');
let student = false,
  log = [],
  fail = false;
global.wx = {
  getStorageSync: () => student,
  cloud: {
    async callFunction({ data }) {
      log.push(data);
      if (fail) throw Error('offline');
      return { result: { items: [] } };
    },
  },
};
test('warm-up and first page share one request, fresh read and writes break reuse', async () => {
  global.getApp = () => ({ globalData: {} });
  api.invalidate();
  const p = api.firstWindows('jinming', 'beiyuan');
  api.warm('windowCatalog', p);
  await Promise.all([api.call('windowCatalog', p), api.call('windowCatalog', p)]);
  assert.equal(log.length, 1);
  await api.call('windowCatalog', p, true);
  await api.call('rate', {});
  await api.call('windowCatalog', p);
  assert.equal(log.length, 4);
  student = true;
  await api.call('windowCatalog', p);
  assert.equal(log.length, 5);
  assert.equal(log.at(-1).studentView, true);
});
test('failed reads never poison retry and school filters stay isolated', async () => {
  log = [];
  api.invalidate();
  fail = true;
  await assert.rejects(api.call('venues', { campusId: 'minglun' }));
  fail = false;
  await api.call('venues', { campusId: 'minglun' });
  await api.call('venues', { campusId: 'jinming' });
  assert.equal(log.length, 3);
});
test('new comments are signed, existing anonymous comments stay private', async () => {
  let page;
  global.Page = (p) => (page = p);
  require('../apps/miniprogram/pages/dish/index');
  page.setData = (d) => Object.assign(page.data, d);
  const call = api.call;
  try {
    api.call = async () => ({ viewerName: '小麦', reviews: [] });
    await page.loadRating();
    assert.equal(page.data.anonymous, false);
    assert.equal(page.data.byline, '小麦');
    api.call = async () => ({
      viewerName: '小麦',
      myComment: '上次的评论',
      myAnonymous: true,
      reviews: [],
    });
    await page.loadRating();
    assert.equal(page.data.anonymous, false);
  } finally {
    api.call = call;
  }
});

test('window menu renders 4-col dish cards directly with felt-tray placeholder, avoids position:static on dish-add, and opens dish detail on row tap', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.resolve(__dirname, '..');
  const dishWxml = fs.readFileSync(path.join(root, 'apps/miniprogram/pages/dish/index.wxml'), 'utf8');
  const dishWxss = fs.readFileSync(path.join(root, 'apps/miniprogram/pages/dish/index.wxss'), 'utf8');
  const menuWxml = fs.readFileSync(path.join(root, 'apps/miniprogram/pages/menu/index.wxml'), 'utf8');
  const menuWxss = fs.readFileSync(path.join(root, 'apps/miniprogram/pages/menu/index.wxss'), 'utf8');

  assert.doesNotMatch(dishWxml, /menu-subwindow/);
  assert.match(dishWxml, /wx:elif="\{\{menu\.length\}\}" class="products"/);
  assert.match(dishWxml, /\/assets\/felt-tray\.png/);
  assert.match(menuWxml, /\/assets\/felt-tray\.png/);
  assert.doesNotMatch(dishWxml, /\/assets\/symbol-/);
  assert.doesNotMatch(menuWxml, /\/assets\/symbol-/);
  assert.match(dishWxml, /class="product"[^>]*bindtap="openItem"/);
  assert.match(dishWxml, /class="dish-add[^"]*"[^>]*catchtap="addPlate"/);
  assert.doesNotMatch(dishWxss, /\.dish-add[^}]*position:\s*static/);
  assert.doesNotMatch(menuWxss, /\.dish-add[^}]*position:\s*static/);
  assert.match(dishWxss, /\.dish-add::after\s*\{\s*display:\s*none\s*\}/);
  assert.match(menuWxss, /\.dish-add::after\s*\{\s*display:\s*none\s*\}/);
  assert.match(dishWxss, /\.screen\.detail\s+\.products\{[^}]*grid-template-columns:\s*repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(menuWxss, /\.menu-layout\s+\.dish-grid\{[^}]*grid-template-columns:\s*repeat\(4,minmax\(0,1fr\)\)/);

  let page;
  global.Page = (p) => (page = p);
  delete require.cache[require.resolve('../apps/miniprogram/pages/dish/index')];
  require('../apps/miniprogram/pages/dish/index');
  page.data = { menu: [{ id: 'd1', name: '番茄牛腩面', photo: '' }] };
  const prevNavigate = wx.navigateTo;
  let navigated = '';
  wx.navigateTo = ({ url }) => {
    navigated = url;
  };
  try {
    page.openItem({ currentTarget: { dataset: { id: 'd1' } } });
    assert.equal(navigated, '/pages/dish/index?id=d1');
  } finally {
    wx.navigateTo = prevNavigate;
  }
});
