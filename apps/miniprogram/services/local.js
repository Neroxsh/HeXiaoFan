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
  return campuses.find((campus) => campus.id === id) || campuses[0];
}

function chooseCampus(onChange) {
  wx.showActionSheet({
    itemList: campuses.map((campus) => campus.name),
    success({ tapIndex }) {
      const campus = campuses[tapIndex];
      if (campus && write('campus', campus.id)) onChange();
    }
  });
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

module.exports = { getCampus, chooseCampus, list, read, write, toggleFavorite, createId };
