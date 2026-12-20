const { campuses } = require('./catalog');

const prefix = 'he-xiao-fan:v1:';

function read(key, fallback) {
  try {
    const stored = wx.getStorageSync(prefix + key);
    return stored === '' || stored === undefined ? fallback : stored;
  } catch {
    wx.showToast({ title: '无法读取本机数据', icon: 'none' });
    return fallback;
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(prefix + key, value);
    return true;
  } catch {
    wx.showToast({ title: '保存失败，请检查本机存储', icon: 'none' });
    return false;
  }
}

function getCampus() {
  const id = read('campus', '');
  const known = campuses.find((x) => x.id === id);
  if (known) return known;
  const saved = read('campus-' + id, null);
  if (saved?.id === id && /^(?:c[a-f0-9]{28}|u[0-9]{10})$/.test(id)) {
    const c = {
      id,
      school: saved.school,
      schoolId: saved.schoolId,
      name: saved.name,
      city: saved.city,
      landmark: '/assets/market-hall.png',
    };
    campuses.push(c);
    return c;
  }
  return campuses[0];
}
function selectCampus(c) {
  if (!campuses.some((x) => x.id === c.id) && !/^(?:c[a-f0-9]{28}|u[0-9]{10})$/.test(c.id)) return false;
  if (!write('campus-' + c.id, c) || !write('campus', c.id)) return false;
  const prior = read('recent-campuses', []);
  write('recent-campuses', [c, ...prior.filter((x) => x.id !== c.id)].slice(0, 6));
  write('health-search', '');
  write('diary-day', '');
  require('./community').invalidate();
  return true;
}
function chooseCampus() {
  wx.navigateTo({ url: '/pages/schools/index' });
}
function campusMeals() {
  const id = getCampus().id;
  return list('meals').filter((m) => (m.campusId || 'jinming') === id);
}
function list(key) {
  const stored = read(key, []);
  return Array.isArray(stored) ? stored : [];
}

function toggleFavorite(id) {
  const favorites = list('favorites');
  const updated = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
  return write('favorites', updated);
}

let sequence = 0;
function createId() {
  sequence += 1;
  return `${Date.now().toString(36)}-${sequence.toString(36)}`;
}

module.exports = {
  selectCampus,
  campusMeals,
  getCampus,
  chooseCampus,
  list,
  read,
  write,
  toggleFavorite,
  createId,
};
