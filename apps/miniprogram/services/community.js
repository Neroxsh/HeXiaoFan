const { initialVenues } = require('./catalog');
const { read, write } = require('./local');

function available() {
  return Boolean(wx.cloud && wx.cloud.callFunction);
}

async function call(action, payload = {}) {
  if (!available()) throw Error('共建服务暂未连接');
  const { result } = await wx.cloud.callFunction({ name: 'campus', data: { action, ...payload, previewRole: read('preview-role', '') } });
  if (!result || result.error) throw Error(result?.error || '请求失败，请重试');
  return result;
}

async function venues(campusId) {
  try {
    return await call('venues', { campusId });
  } catch {
    return initialVenues.filter((item) => item.campusId === campusId);
  }
}

async function upload(file) {
  if (!file) throw Error('请选择图片');
  const info = await call('ticket');
  return (await wx.cloud.uploadFile({ cloudPath: info.path, filePath: file.tempFilePath })).fileID;
}

function choosePhoto() {
  return new Promise((resolve, reject) => wx.chooseMedia({
    count: 1, mediaType: ['image'], sourceType: ['camera', 'album'], sizeType: ['compressed'],
    success({ tempFiles }) { resolve(tempFiles[0]); },
    fail(error) { if (/cancel/i.test(error.errMsg || '')) resolve(null); else reject(Error('无法打开照片')); }
  }));
}

function rememberDish(dish) {
  write('recent-dish', dish);
}

module.exports = { available, call, venues, upload, choosePhoto, rememberDish };
