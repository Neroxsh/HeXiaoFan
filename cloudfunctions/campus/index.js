const cloud = require('wx-server-sdk');
const { ocr } = require('tencentcloud-sdk-nodejs-ocr');
const { handler, hash } = require('./domain');
const { parseMenu } = require('./menu-ocr');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const command = db.command;
const { HXF_ADMIN_OPENIDS = '', HXF_ADMIN_ACCOUNT_IDS = '', HXF_ENV_ID = '', HXF_APP_ID = '', OCR_SECRET_ID, OCR_SECRET_KEY, OCR_REGION = 'ap-guangzhou' } = process.env;
const ids = (list) => new Set(list.split(',').map((value) => value.trim()).filter(Boolean));
const admins = ids(HXF_ADMIN_OPENIDS);
const adminAccounts = ids(HXF_ADMIN_ACCOUNT_IDS);

function makeStore(context = db) {
  const collection = (name) => context.collection('hxf_' + name);
  return {
    async get(name, id) {
      if (!id || !/^[a-z0-9]+$/.test(id)) return null;
      try {
        const { data } = await collection(name).doc(id).get();
        if (!data) return null;
        const { _id, ...value } = data;
        return value;
      } catch (error) {
        if (error.errCode === -502004 || /document.*(not exist|not found)|DOCUMENT_NOT_EXIST/i.test(error.message || error.errMsg || '')) return null;
        throw error;
      }
    },
    async put(name, id, data) { await collection(name).doc(id).set({ data }); },
    async list(name, filter, options) {
      const { limit, cursor, contains, offset, descending, ranking } = options;
      const where = { ...filter };
      if (cursor) where._id = descending ? command.lt(cursor) : command.gt(cursor);
      if (contains) where.search = db.RegExp({ regexp: contains.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') });
      let query = collection(name).where(where);
      if (ranking) query = query.orderBy('count', 'desc');
      query = query.orderBy('_id', descending ? 'desc' : 'asc');
      if (offset) query = query.skip(offset);
      const { data } = await query.limit(limit).get();
      return data.map(({ _id, ...value }) => value);
    },
    async count(name, where) { return (await collection(name).where(where).count()).total; },
    async transaction(callback) { return db.runTransaction((transaction) => callback(makeStore(transaction))); }
  };
}

const media = {
  path(fileID) {
    if (!HXF_ENV_ID) throw Error('云存储尚未配置');
    if (!fileID.startsWith('cloud://' + HXF_ENV_ID + '.')) return '';
    return fileID.match(/^cloud:\/\/[a-z0-9.-]+\/incoming\/([a-z0-9]+)\.jpg$/i)?.[1] || '';
  },
  async check(fileID) {
    const { fileList } = await cloud.getTempFileURL({ fileList: [fileID] });
    if (!fileList?.[0]?.tempFileURL || fileList[0].status !== 0) throw Error('图片未上传成功');
  },
  async urls(files) {
    const { fileList } = await cloud.getTempFileURL({ fileList: files });
    return Object.fromEntries(fileList.filter((file) => file.status === 0).map((file) => [file.fileID, file.tempFileURL]));
  }
};

async function recognize(fileID) {
  if (!OCR_SECRET_ID || !OCR_SECRET_KEY) throw Error('自动识别未接通，可手动填写');
  const { fileContent } = await cloud.downloadFile({ fileID });
  if (!fileContent?.length || fileContent.length > 8 * 1024 * 1024) throw Error('请上传 8 MB 以内的图片');
  const client = new ocr.v20181119.Client({
    credential: { secretId: OCR_SECRET_ID, secretKey: OCR_SECRET_KEY },
    region: OCR_REGION,
    profile: { httpProfile: { endpoint: 'ocr.tencentcloudapi.com', reqTimeout: 12 } }
  });
  const { TextDetections = [] } = await client.GeneralAccurateOCR({ ImageBase64: fileContent.toString('base64') });
  return parseMenu(TextDetections.map(({ DetectedText, Polygon }) => ({
    text: DetectedText, box: (Polygon || []).map(({ X, Y }) => [X, Y])
  })).filter(({ box }) => box.length));
}

exports.main = async (event) => {
  const { OPENID, APPID, SOURCE } = cloud.getWXContext();
  if (!HXF_APP_ID || HXF_APP_ID !== APPID || !OPENID || !String(SOURCE || '').split(',').includes('wx_client')) return { error: '请在绑定的小程序中打开' };
  try { return await handler({ store: makeStore(), recognize, media, isAdmin: (id) => admins.has(id) || adminAccounts.has(hash(id)), openId: OPENID })(event); }
  catch (error) {
    if (error.errCode || error.code) { console.error(error.errCode || error.code); return { error: '操作未完成，请稍后重试' }; }
    return { error: error.message || '操作未完成，请稍后重试' };
  }
};
