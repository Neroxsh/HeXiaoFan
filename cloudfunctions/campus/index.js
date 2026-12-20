const cloud = require('wx-server-sdk');
const { handler, hash } = require('./domain');
const { config, ENV_ID } = require('./cloud-config');
const { mediaAdapter } = require('./media');

cloud.init({ env: ENV_ID, timeout: 60000 });
const db = cloud.database();
const command = db.command;
const { HXF_ADMIN_OPENIDS = '', HXF_ADMIN_ACCOUNT_IDS = '' } = process.env;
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
        const doc=Array.isArray(data)?data[0]:data;
        if (!doc || !Object.keys(doc).length) return null;
        const { _id, ...value } = doc;
        return value;
      } catch (error) {
        if (error.errCode === -502004 || /document.*(not exist|not found)|DOCUMENT_NOT_EXIST/i.test(error.message || error.errMsg || '')) return null;
        throw error;
      }
    },
    async remove(name, id) { await collection(name).doc(id).remove(); },
    async put(name, id, data) { await collection(name).doc(id).set({ data }); },
    async list(name, filter, options) {
      const { limit, cursor, contains, offset, descending, ranking } = options;
      const where = { ...filter };
      if (cursor) where._id = descending ? command.lt(cursor) : command.gt(cursor);
      if (contains) where.search = db.RegExp({ regexp: contains.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') });
      if(options.byTime){
        const b=options.boundary;
        const seek=b?command.or([
          {...where,updatedAt:command.lt(b.updatedAt)},
          {...where,updatedAt:b.updatedAt,_id:command.lt(b.id)}
        ]):where;
        const {data}=await collection(name).where(seek).orderBy('updatedAt','desc').orderBy('_id','desc').limit(limit).get();
        return data.map(({_id,...value})=>value);
      }
      let query = collection(name).where(where);
      if (options.approvals) query=query.orderBy('reviewedAt','desc');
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

const store=makeStore();
exports.main = async (event, context) => {
  const { OPENID, APPID, SOURCE } = cloud.getWXContext();
  try {
    const cfg=config();
    const isHttp = typeof event?.httpMethod === 'string' && event.httpMethod.length > 0;
    if(event?.action==='desktop'||isHttp){
      if(!isHttp && (OPENID || String(SOURCE||'').includes('wx_client')))return {error:'管理授权无效'};
      const desk=require('./desktop');
      return await (isHttp?desk.gateway:desk.dispatch)(event,{
        roots:new Set([...adminAccounts,...Array.from(admins,hash)]),store,cfg,media:mediaAdapter(cloud,store,cfg.bucket)
      });
    }
    if (APPID!==cfg.appId || !OPENID || !String(SOURCE||'').split(',').includes('wx_client')) return {error:'请在绑定的小程序中打开'};
    const media=mediaAdapter(cloud,store,cfg.bucket);
    const root=admins.has(OPENID)||adminAccounts.has(hash(OPENID));
    const actor=root?null:await store.get('accounts',hash(OPENID));
    const authorized=root||require('./desktop').isCampusAdmin(actor,event);
    return await handler({store,ratingsEnabled:cfg.ratingsEnabled,activitiesEnabled:cfg.activitiesEnabled,requireRatingReview:false,moderation:async(content)=>{const r=await cloud.openapi.security.msgSecCheck({version:2,scene:2,openid:OPENID,content});if(r.result?.suggest!=='pass')throw Error('内容未通过安全检查');},media,isAdmin:(id)=>id===OPENID&&authorized,openId:OPENID})(event);
  } catch(error){
    if(error.errCode||error.code){console.error('campus error',error.errCode||error.code);return {error:'云端操作未完成，请检查部署配置或稍后重试'};}
    return {error:error.message||'操作未完成，请稍后重试'};
  }
};
