const { initialVenues } = require('./catalog');
const { read, write, getCampus } = require('./local');
function available() {
  return Boolean(wx.cloud && wx.cloud.callFunction);
}
// Retain only short-lived reads in this mini-program session. Mutations invalidate in-flight results too.
const reads = new Map();
const ttl = {
  venues: 45000,
  homeSettings: 30000,
  activities: 30000,
  windowCatalog: 30000,
  dishes: 30000,
  windowInfo: 20000,
  dish: 20000,
  venueInfo: 20000,
  account: 12000,
  myActivity: 12000,
  ratingDetail: 12000,
};
let revision = 0;
function invalidate() {
  revision++;
  reads.clear();
}
function revisionKey() {
  return getCampus().id+':'+revision + ':' + Boolean(read('student-view', false));
}
async function request(action, payload = {}) {
  if (!available()) throw Error('尚未连接云服务');
  const scopeCampus=getCampus().id;
  const tracked=['uploadImage','submit'].includes(action);
  const requestKey=tracked ? Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2) : '';
  const invoke=data=>wx.cloud.callFunction({
    name:'campus',data:{...data,scopeCampus,studentView:read('student-view',false)===true}
  }).then(r=>r.result);
  const timeout=e=>/-404012|timeout|timed out/i.test([e?.errCode,e?.errMsg,e?.message].join(' '));
  const started=Date.now();
  let result;
  try {
    result=await invoke({action,...payload,...(tracked?{requestKey}:{})});
  } catch(e) {
    if(!timeout(e))throw e;
    if(!tracked)throw Error('请求超时，请稍后刷新确认');
    const pending=action==='uploadImage'?'照片上传超时，请重新选图':'提交超时，请先查看我的投稿';
    const until=started+120000;
    let retried=false;
    while(Date.now()<until && scopeCampus===getCampus().id){
      let timer,reply;
      try{
        reply=await Promise.race([
          invoke({action:'operationStatus',operation:action,requestKey,fileID:payload.fileID||payload.coverFileID||''}),
          new Promise(resolve=>{timer=setTimeout(()=>resolve(null),until-Date.now());})
        ]);
      }catch(ex){if(!timeout(ex))throw Error('网络中断，暂时无法确认处理结果');}
      finally{clearTimeout(timer);}
      if(reply?.done){result=reply.value;break;}
      if(reply?.error)throw Error(reply.error==='功能不可用'?'暂时无法查询上传进度，请稍后重试':reply.error);
      if(action==='uploadImage' && reply?.done===false && !retried && until-Date.now()>46000 && scopeCampus===getCampus().id){
        retried=true;
        try {
          const retry=await invoke({action,...payload,requestKey});
          if(retry?.fileID){result=retry;break;}
          if(retry?.error && retry.error!=='照片已请求上传'){result=retry;break;}
        }catch(ex){if(!timeout(ex))break;}
      }
      const remaining=until-Date.now();
      if(remaining<=0)break;
      await new Promise(resolve=>setTimeout(resolve,Math.min(3000,remaining)));
    }
    if(!result)throw Error(pending);
  }
  if(scopeCampus!==getCampus().id) throw Error('校区已切换');
  if(result?.error==='功能不可用' && action==='publishReviewV2')throw Error('云端评价版本过旧，未提交，草稿已保留');
  if(result?.error==='功能不可用') throw Error('云端版本暂不支持此操作');
  if (!result || result.error) throw Error(result?.error || '请求失败，请重试');
  return result;
}
async function call(action, payload = {}, fresh = false) {
  if (!Object.prototype.hasOwnProperty.call(ttl, action)) {
    if (
      /^(rate|reply|report|login|logout|update|review|submit|claim|admin|save|archive|delete|publish|edit|correct|add|remove|apply|approve|withdraw|create|revoke|setPlan)/i.test(
        action,
      )
    ) {
      invalidate();
      try {
        const scope = getCampus().id;
        const result = await request(action, payload);
        if (action === 'submit' && result.status === 'processing' && !result.reviewIncomplete) {
          try {
            let batch;
            do {
              batch = await request('review',{id:result.id,verdict:'approved',resume:true});
            } while (batch.more && scope === getCampus().id);
            if (batch.ok && !batch.more) result.status = 'approved';
          } catch (_) { result.reviewIncomplete = true; }
        }
        return result;
      } finally {
        invalidate();
      }
    }
    return request(action, payload);
  }
  const key = JSON.stringify([revisionKey(), action, payload]);
  const hit = reads.get(key);
  if (!fresh && hit && hit.until > Date.now()) return hit.promise;
  const entry = { until: Date.now() + ttl[action] };
  entry.promise = request(action, payload).catch((error) => {
    if (reads.get(key) === entry) reads.delete(key);
    throw error;
  });
  if (reads.size >= 48) reads.delete(reads.keys().next().value);
  reads.set(key, entry);
  return entry.promise;
}
function warm(action, payload) {
  if (typeof getApp === 'function' && available()) call(action, payload).catch(() => {});
}
function windowMenu(dish, query = '', after = null) {
  return {
    campusId: dish.campusId,
    venueId: dish.venueId,
    floor: dish.floor,
    window: dish.windowName || dish.name,
    query,
    after,
    skipWindowList: true,
  };
}
function firstWindows(campusId, venueId) {
  return {
    campusId,
    venueId,
    floor: '',
    window: '',
    query: '',
    category: '全部',
    price: '',
    minScore: 0,
    activityOnly: false,
    after: null,
  };
}
async function venues(campusId) {
  try {
    const rows = await call('venues', { campusId });
    require('./catalog').rememberVenues(rows);
    return rows;
  } catch (e) {
    if (typeof getApp === 'function') throw e;
    return initialVenues.filter((v) => v.campusId === campusId);
  }
}
async function upload(file, purpose = 'menu') {
  return (await uploadPhoto(file,purpose)).fileID;
}
async function uploadPhoto(file, purpose) {
  if (!file) throw Error('请选择图片');
  const full = purpose==='menu'||purpose==='windowPhoto';
  if (!full && file.size > 8 * 1024 * 1024) throw Error('照片超过8MB，请重拍');
  const readImage = path => new Promise((resolve,reject) =>
    wx.getFileSystemManager().readFile({filePath:path,encoding:'base64',success:r=>resolve(r.data),fail:reject}));
  const limit=full?480000:1800000, target=limit;
  const fits = data => data && data.length<=limit && (!full || /^(?:\/9j\/|iVBOR)/.test(data));
  const src=file.tempFilePath;
  let image = file.size > limit*3/4 ? '' : await readImage(src);
  if (fits(image) && image.length<=target) return sendPhoto(image,purpose);
  let info;
  if(full && wx.getImageInfo){
    try { info=await new Promise((success,fail)=>wx.getImageInfo({src,success,fail})); } catch {}
  }
  const edge=Math.max(info?.width||0,info?.height||0);
  const passes=full ? [[2560,88],[2240,84],[2048,80],[1920,75],[1600,70],[1440,62]] : [[0,85],[0,70],[0,55]];
  for (const [maxEdge,quality] of passes) {
    if (!wx.compressImage) break;
    const size=edge>maxEdge && maxEdge ? {
      compressedWidth:Math.max(1,Math.round(info.width*maxEdge/edge)),
      compressedHeight:Math.max(1,Math.round(info.height*maxEdge/edge))
    } : {};
    try {
      const out=await new Promise((success,fail)=>wx.compressImage({src,...size,quality,success,fail}));
      const candidate=await readImage(out.tempFilePath);
      if(fits(candidate) && (!fits(image)||candidate.length<image.length)) image=candidate;
      if(fits(image) && image.length<=target) break;
    } catch { continue; }
  }
  if(!fits(image))throw Error('请选用较小的 JPG 或 PNG 照片');
  return sendPhoto(image,purpose);
}
async function sendPhoto(image,purpose){
  const result = await call('uploadImage', { image, purpose });
  if(!result?.fileID)throw Error('照片上传未完成');
  return {fileID:result.fileID,image};
}
function choosePhoto(kind) {
  return new Promise((resolve, reject) =>
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      sizeType: ['compressed'],
      success({ tempFiles }) {
        resolve(tempFiles[0]);
      },
      fail(e) {
        if (/cancel/i.test(e.errMsg || '')) resolve(null);
        else reject(Error('无法打开照片，请检查权限'));
      },
    }),
  );
}
function rememberDish(dish) {
  write('recent-dish', dish);
}
module.exports = {
  invalidate,
  revisionKey,
  warm,
  windowMenu,
  firstWindows,
  available,
  call,
  venues,
  upload,
  choosePhoto,
  rememberDish,
};
