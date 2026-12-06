const { readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const { beforeEach, test } = require('node:test');
const { describeDish } = require('../apps/miniprogram/services/catalog');
const { chinaDay, validateMeal } = require('../apps/miniprogram/services/records');

const root = resolve(__dirname, '..');
const mini = resolve(root, 'apps/miniprogram');
const dish = {
  id: 'test-dish', name: '测试菜', campusId: 'jinming', venueName: '北苑餐厅',
  floor: '一楼', windowName: '测试窗口', portion: '', price: 920
};

let storage;
let route;
let cloud;
function loadPage(pageName) {
  const modulePath = require.resolve('../apps/miniprogram/pages/' + pageName + '/index');
  delete require.cache[modulePath];
  let page;
  global.Page = (options) => { page = { ...options, data: structuredClone(options.data) }; };
  require(modulePath);
  page.setData = (changes) => {
    for (const [key, value] of Object.entries(changes)) {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
      const parent = parts.slice(0, -1).reduce((data, part) => data[part], page.data);
      parent[parts.at(-1)] = value;
    }
  };
  return page;
}

function event(value, dataset = {}) { return { detail: { value }, currentTarget: { dataset } }; }

beforeEach(() => {
  storage = new Map();
  route = '';
  cloud = async ({ action }) => action === 'dish' ? { dish } : { error: '未连接测试服务' };
  global.wx = {
    getStorageSync: (key) => structuredClone(storage.get(key) ?? ''),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    showActionSheet: ({ success }) => success({ tapIndex: 1 }),
    showModal: ({ success }) => success({ confirm: true }),
    showToast() {},
    navigateTo: ({ url }) => { route = url; },
    redirectTo: ({ url }) => { route = url; },
    navigateBack: () => { route = 'back'; },
    cloud: {
      callFunction: async ({ data }) => ({ result: await cloud(data) }),
      uploadFile: async () => ({ fileID: 'test-file' })
    },
    chooseMedia: ({ success }) => success({ tempFiles: [{ tempFilePath: 'test.jpg' }] })
  };
});

test('all ten native pages resolve and bind their documented handlers', () => {
  const project = JSON.parse(readFileSync(resolve(root, 'project.config.json'), 'utf8'));
  assert.equal(resolve(root, project.miniprogramRoot), mini);
  const app = JSON.parse(readFileSync(resolve(mini, 'app.json'), 'utf8'));
  assert.deepEqual(app.tabBar.list.map((tab) => tab.text), ['食堂', '记餐', '共建', '我的']);
  assert.equal(app.darkmode, false);
  assert.ok(existsSync(resolve(mini, app.sitemapLocation)));
  for (const tab of app.tabBar.list) {
    assert.ok(app.pages.includes(tab.pagePath));
    for (const icon of [tab.iconPath, tab.selectedIconPath]) {
      const image = readFileSync(resolve(mini, icon));
      assert.ok(image.length < 40 * 1024);
      assert.ok(image.readUInt32BE(16) <= 81 && image.readUInt32BE(20) <= 81);
    }
  }
  for (const path of app.pages) {
    const page = loadPage(path.split('/')[1]);
    JSON.parse(readFileSync(resolve(mini, path + '.json'), 'utf8'));
    const wxml = readFileSync(resolve(mini, path + '.wxml'), 'utf8');
    for (const [, handler] of wxml.matchAll(/\bbind\w+="(\w+)"/g)) assert.equal(typeof page[handler], 'function', path + ' is missing ' + handler);
  }
});

test('only verified venues seed the campus directory and venue links open menus', async () => {
  const canteen = loadPage('canteen');
  await canteen.onShow();
  assert.deepEqual(canteen.data.venues.map((venue) => venue.name), ['北苑餐厅', '教苑餐厅']);
  assert.deepEqual(canteen.data.dishes, []);
  canteen.openVenue(event('', { id: 'beiyuan' }));
  assert.equal(route, '/pages/menu/index?id=beiyuan');
  canteen.selectCampus();
  await canteen.onShow();
  assert.equal(canteen.data.campus.id, 'minglun');
  assert.deepEqual(canteen.data.venues, []);
});

test('dish favorites and quick meals retain their original campus', async () => {
  const page = loadPage('dish');
  await page.onLoad({ id: dish.id });
  page.favorite();
  assert.equal(page.data.saved, true);
  page.logMeal();
  assert.equal(route, '/pages/meal/index?dishId=test-dish');
  const profile = loadPage('profile');
  await profile.onShow();
  assert.equal(profile.data.favorites[0].campusId, 'jinming');
  const meal = loadPage('meal');
  meal.onLoad({ dishId: dish.id });
  assert.equal(meal.data.form.name, dish.name);
  meal.save();
  meal.save();
  const diary = loadPage('diary');
  diary.onShow();
  assert.equal(diary.data.summary.count, 1);
  assert.equal(diary.data.summary.spent, '9.20');
  assert.equal(diary.data.summary.rows[0].campusName, describeDish(dish).campusName);
});

test('OCR results can be corrected and submitted with campus, floor and window', async () => {
  let submitted;
  cloud = async (data) => {
    if (data.action === 'venues') return [{ id: 'beiyuan', name: '北苑餐厅' }];
    if (data.action === 'account') return { account: { role: 'student' } };
    if (data.action === 'ticket') return { path: 'incoming/test' };
    if (data.action === 'recognize') return { rows: [{ name: '原菜名', price: '10' }] };
    if (data.action === 'submit') { submitted = data; return { id: 'result' }; }
    throw Error(data.action);
  };
  const page = loadPage('submit');
  await page.onLoad({ venue: 'beiyuan', floor: '一楼' });
  await page.pick();
  page.changeRow(event('更正菜名', { index: 0, field: 'name' }));
  page.field(event('第一窗口', { field: 'windowName' }));
  await page.submit();
  assert.equal(submitted.rows[0].name, '更正菜名');
  assert.equal(submitted.windowName, '第一窗口');
  assert.equal(submitted.venueId, 'beiyuan');
  assert.equal(route, '/pages/submissions/index?id=result');
});

test('meal dates follow Beijing midnight and inputs reject invalid dates and decimals', () => {
  assert.equal(chinaDay(new Date('2025-03-01T15:59:59Z')), '2025-03-01');
  assert.equal(chinaDay(new Date('2025-03-01T16:00:00Z')), '2025-03-02');
  const base = { name: '米饭', amount: '', calories: '', day: '2025-03-01', type: '午餐', portion: '' };
  assert.equal(validateMeal(base).value.cents, null);
  assert.equal(validateMeal({ ...base, amount: '0' }).value.cents, 0);
  assert.ok(validateMeal({ ...base, amount: '9.225' }).error);
  assert.ok(validateMeal({ ...base, day: '2025-02-30' }).error);
});
