const { readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const { beforeEach, test } = require('node:test');
const { findDish, getDishes } = require('../apps/miniprogram/services/catalog');
const { chinaDay, validateMeal } = require('../apps/miniprogram/services/records');

const root = resolve(__dirname, '..');
const mini = resolve(root, 'apps/miniprogram');
let storage;
let route;

function loadPage(pageName) {
  const modulePath = require.resolve(`../apps/miniprogram/pages/${pageName}/index`);
  delete require.cache[modulePath];
  let page;
  global.Page = (options) => { page = { ...options, data: structuredClone(options.data) }; };
  require(modulePath);
  page.setData = (data) => {
    for (const [key, value] of Object.entries(data)) {
      const [field, property] = key.split('.');
      if (property) page.data[field][property] = value;
      else page.data[field] = value;
    }
  };
  return page;
}

function event(value, dataset = {}) {
  return { detail: { value }, currentTarget: { dataset } };
}

beforeEach(() => {
  storage = new Map();
  route = '';
  global.wx = {
    getStorageSync: (key) => structuredClone(storage.get(key) ?? ''),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    showActionSheet: ({ success }) => success({ tapIndex: 1 }),
    showModal: ({ success }) => success({ confirm: true }),
    showToast() {},
    pageScrollTo() {},
    navigateTo: ({ url }) => { route = url; },
    navigateBack: () => { route = 'back'; }
  };
});

test('mini program paths, template handlers and native tabs resolve', () => {
  const project = JSON.parse(readFileSync(resolve(root, 'project.config.json'), 'utf8'));
  assert.equal(resolve(root, project.miniprogramRoot), mini);
  const app = JSON.parse(readFileSync(resolve(mini, 'app.json'), 'utf8'));
  assert.deepEqual(app.tabBar.list.map((tab) => tab.text), ['食堂', '记餐', '共建', '我的']);
  for (const tab of app.tabBar.list) {
    assert.ok(app.pages.includes(tab.pagePath));
    for (const icon of [tab.iconPath, tab.selectedIconPath]) {
      const image = readFileSync(resolve(mini, icon));
      assert.ok(image.length < 40 * 1024);
      assert.ok(image.readUInt32BE(16) <= 81 && image.readUInt32BE(20) <= 81);
    }
  }
  for (const path of [app.themeLocation, app.sitemapLocation]) {
    assert.ok(existsSync(resolve(mini, path)));
  }
  for (const path of app.pages) {
    const page = loadPage(path.split('/')[1]);
    JSON.parse(readFileSync(resolve(mini, `${path}.json`), 'utf8'));
    const wxml = readFileSync(resolve(mini, `${path}.wxml`), 'utf8');
    for (const [, handler] of wxml.matchAll(/\bbind\w+="(\w+)"/g)) {
      assert.equal(typeof page[handler], 'function', `${path} is missing ${handler}`);
    }
    for (const [, image] of wxml.matchAll(/\bsrc="\/([^"]+)"/g)) {
      assert.ok(existsSync(resolve(mini, image)), `Missing ${image}`);
    }
  }
});

test('menu search, filters and random picks stay within the active campus', () => {
  const canteen = loadPage('canteen');
  canteen.onShow();
  canteen.search(event('面食'));
  assert.deepEqual(canteen.data.dishes.map((dish) => dish.id), ['ml-01', 'ml-02']);
  canteen.shuffle();
  const first = canteen.data.pick.id;
  canteen.shuffle();
  assert.notEqual(canteen.data.pick.id, first);
  canteen.filter(event(null, { id: 'ml-west' }));
  assert.equal(canteen.data.dishes.length, 0);
  canteen.selectCampus();
  assert.equal(canteen.data.campus.id, 'jinming');
  assert.equal(canteen.data.query, '');
  assert.equal(canteen.data.active, '');
  assert.equal(canteen.data.pick, null);
  assert.ok(canteen.data.dishes.every((dish) => dish.campusId === 'jinming'));
  assert.deepEqual(getDishes({ campusId: 'longzihu', canteenId: 'ml-east' }), []);
});

test('dish favorites and quick meals retain their original campus', () => {
  const expected = findDish('ml-01');
  const dish = loadPage('dish');
  dish.onLoad({ id: expected.id });
  dish.favorite();
  assert.equal(dish.data.saved, true);
  dish.logMeal();
  assert.equal(route, '/pages/meal/index?dishId=ml-01');

  const profile = loadPage('profile');
  profile.onShow();
  profile.selectCampus();
  assert.equal(profile.data.campus.id, 'jinming');
  assert.equal(profile.data.favorites[0].campusId, 'minglun');
  const meal = loadPage('meal');
  meal.onLoad({ dishId: expected.id });
  assert.equal(meal.data.form.name, expected.name);
  meal.input(event('9.20', { field: 'amount' }));
  meal.save();
  meal.save();
  assert.equal(route, 'back');

  const diary = loadPage('diary');
  diary.onShow();
  assert.equal(diary.data.summary.count, 1);
  assert.equal(diary.data.summary.spent, '9.20');
  assert.equal(diary.data.summary.calories, '—');
  const record = diary.data.summary.rows[0];
  assert.equal(record.campusName, expected.campusName);

  const edit = loadPage('meal');
  edit.onLoad({ id: record.id });
  edit.input(event('0', { field: 'calories' }));
  edit.save();
  diary.onShow();
  assert.equal(diary.data.summary.calories, 0);
  edit.remove();
  diary.onShow();
  assert.equal(diary.data.summary.count, 0);
});

test('drafts stay local and are listed only for their original campus', () => {
  const page = loadPage('contribute');
  page.onShow();
  page.open(event());
  page.save();
  assert.ok(page.data.error);
  page.input(event('东区食堂一楼', { field: 'location' }));
  page.input(event('补录菜单内容', { field: 'details' }));
  page.save();
  assert.equal(page.data.drafts.length, 1);
  page.open(event(null, { id: page.data.drafts[0].id }));
  page.input(event('更新菜单内容', { field: 'details' }));
  page.save();
  assert.equal(page.data.drafts.length, 1);
  assert.equal(page.data.drafts[0].details, '更新菜单内容');
  const profile = loadPage('profile');
  profile.selectCampus();
  page.onShow();
  assert.deepEqual(page.data.drafts, []);
  assert.equal(storage.get('he-xiao-fan:v1:drafts').length, 1);
});

test('meal dates follow Beijing midnight and inputs reject invalid dates and decimals', () => {
  assert.equal(chinaDay(new Date('2025-03-01T15:59:59Z')), '2025-03-01');
  assert.equal(chinaDay(new Date('2025-03-01T16:00:00Z')), '2025-03-02');
  const base = { name: ' 米饭 ', amount: '', calories: '', day: '2025-03-01', type: '午餐', portion: '' };
  assert.equal(validateMeal(base).value.cents, null);
  assert.equal(validateMeal({ ...base, amount: '0' }).value.cents, 0);
  assert.ok(validateMeal({ ...base, amount: '9.225' }).error);
  assert.ok(validateMeal({ ...base, day: '2025-02-30' }).error);
});
