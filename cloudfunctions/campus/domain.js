const { createHash, randomBytes } = require('node:crypto');
const seed = require('./seed.json');
const ratings = require('./ratings');
const plans = require('./plans');
const browse = require('./browse');
const venueTypes = require('./venue-types');

const directory = require('./directory');
const campuses = new Set(directory.seeds.map(c=>c.id));
const floors = new Set(['一楼', '二楼', '三楼', '四楼', '五楼', '地下一楼', '室外']);
const labels = { student: '学生', merchant: '商家', admin: '管理员' };
const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 28);
const id = () => Date.now().toString(36) + randomBytes(9).toString('hex');
const key = (value) => text(value, 65);
const text = (value, size = 40) =>
  typeof value === 'string' ? value.normalize('NFKC').trim().slice(0, size) : '';
const venueKey = (value) =>
  text(value, 100)
    .replace(/(?:餐厅|食堂)$/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
const searchText = (value) => text(value, 100).toLowerCase().replace(/\s+/g, '');
const money = (value) => {
  const raw = text(value, 8);
  if (!raw) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(raw)) throw Error('价格格式不正确');
  const [whole, cents = ''] = raw.split('.');
  return Number(whole) * 100 + Number(cents.padEnd(2, '0'));
};
const labelPrice = (price) => (price === null ? '—' : '¥' + (price / 100).toFixed(price % 100 ? 2 : 0));
const accountOutput = (account, role) =>
  account && {
    id: account.id,
    name: account.name,
    role,
    avatarFile: account.avatarFile || '',
    approvedMerchant: Boolean(account.approvedMerchant),
    roleLabel: labels[role],
    campusId: account.campusId || '',
    venueId: account.venueId,
    venueName: account.venueName,
    floor: account.floor,
    windowName: account.windowName,
  };

function splitPage(items, size) {
  const result = items.slice(0, size);
  return { items: result, next: items.length > size ? result.at(-1).id : null };
}

function menuRows(input, allowEmpty = false) {
  if (!Array.isArray(input) || (!allowEmpty && input.length < 1) || input.length > 300)
    throw Error('请填写 1–300 项菜品');
  const rows = input.map((row) => {
    const name = text(row?.name);
    if (!name) throw Error('请填写菜名或删除空白项');
    if (typeof row.price !== 'string') throw Error('价格格式不正确');
    const price = money(row.price);
    return {
      name,
      price,
      priceLabel: labelPrice(price),
      ...(row.dishId ? { dishId: key(row.dishId) } : {}),
    };
  });
  if (new Set(rows.map(({ name }) => searchText(name))).size !== rows.length)
    throw Error('请合并重复菜名');
  return rows;
}

function handler(options){
 return async(event={})=>{
   const {store,openId,isAdmin,moderation}=options;
   const actorId=options.operatorId||(openId?hash(openId):'');
   if(['campusSearch','campusRequests','submitCampus','reviewCampus'].includes(event.action)){
     return directory.directory(event,{store,actorId,hash,moderation,admin:!!options.operatorId||!!openId&&isAdmin(openId),signedIn:async()=>{if(!actorId||!await store.get('accounts',actorId))throw Error('请先微信登录')}});
   }
   const scope=event.scopeCampus || event.campusId || '';
   if(typeof scope!=='string')throw Error('请选择校区');
   if(scope && !campuses.has(scope) && !directory.universities.has(scope)){
     const row=/^c[a-f0-9]{28}$/.test(scope) && await store.get('plans',scope);
     if(!row || row.type!=='campus-v1'||row.status!=='approved'||row.id!==scope)throw Error('请选择校区');
   }
   if(scope && [event.campusId,event.edits?.campusId].some(x=>x&&x!==scope))throw Error('请切换到对应校区');
   return scopedHandler({...options,scope,studentView:event.studentView===true,accountStats:async id=>{const r=await store.get('ratingStats',id);return (scope?r?.campusId===scope:campuses.has(r?.campusId))?r:null;},store:directory.isolate(store,scope)})(event);
 };
}
function scopedHandler({
  scope,accountStats,studentView,operatorId,
  store,
  ratingsEnabled = true,
  activitiesEnabled = true,
  requireRatingReview = false,
  moderation,
  media,
  isAdmin,
  openId,
  source = 'wechat',
}) {
  const actorId = operatorId || (openId ? hash(openId) : '');
  const pseudonym = actorId ? '同学 ' + actorId.slice(0, 4).toUpperCase() : '';
  const admin = Boolean(operatorId || (openId && isAdmin(openId)));
  const account = () => (actorId ? store.get('accounts', actorId) : null);
  const roleFor = (user) => (admin ? 'admin' : user?.approvedMerchant ? 'merchant' : 'student');
  async function ownAccount(user) {
    const output = accountOutput(user, admin && studentView ? 'student' : roleFor(user));
    if (!output) return null;
    if (output.venueId && !output.campusId)
      output.campusId =
        ((await store.get('venues', output.venueId)) || seed.find((v) => v.id === output.venueId))
          ?.campusId || '';
    const file = output.avatarFile;
    delete output.avatarFile;
    if (file) {
      try {
        output.avatar = (await media.urls([file]))[file] || '';
      } catch {
        output.avatar = '';
      }
    }
    return output;
  }
  async function signedIn() {
    const user = await account();
    if (!user) throw Error('请先微信登录');
    return user;
  }
  async function allVenues(campusId) {
    const initial = seed.filter((item) => item.campusId === campusId);
    const rows = [];
    for (let page = 0; page < 10; page++) {
      const batch = await store.list('venues', { campusId }, { limit: 100, cursor: rows.at(-1)?.id });
      rows.push(...batch);
      if (batch.length < 100) break;
      if (page === 9) throw Error('场所较多，请稍后刷新');
    }
    const merged = new Map(initial.map((v) => [v.id, v]));
    for (const v of rows) if (v.archived) merged.delete(v.id); else if (v.approved) merged.set(v.id, v);
    return [...merged.values()].map(
      ({ id, name, campusId, kind, floors, rating, displayName, floorLabels }) => ({
        id,
        name,
        campusId,
        kind,
        floors,
        displayName: displayName || name,
        floorLabels: floorLabels || {},
        ...(ratingsEnabled ? ratings.visible(rating, 'venue') : { score: null, count: 0 }),
      })
    );
  }
  async function ownedFile(fileID, repository = store) {
    const filePath = media.path(fileID);
    if (!filePath) throw Error('请选择有效的上传文件');
    const ticket = await repository.get('uploads', filePath);
    if (
      !ticket ||
      ticket.owner !== actorId ||
      (media.upload && (!ticket.cloudFileID || ticket.status !== 'ready')) ||
      Date.now() - ticket.createdAt > 1000 * 60 * 60 * 24
    )
      throw Error('上传文件无效或已经过期');
    return ticket;
  }
  async function photos(rows) {
    const files = [...new Set(rows.map((row) => row.fileID || row.photoFile).filter(Boolean))];
    const urls = files.length ? await media.urls(files) : {};
    return rows.map(({ fileID, photoFile, owner, ...row }) => ({
      ...row,
      photo: urls[fileID || photoFile] || '',
    }));
  }
  function whereCampus(value) {
    if (scope ? value!==scope : !campuses.has(value)) throw Error('请选择校区');
    return value;
  }
  async function activeDish(d, tx = store) {
    if (!d || d.archived) return false;
    const w = d.windowId ? await tx.get('windows', d.windowId) : null;
    return !w?.archived;
  }
  function windowPublic(w) {
    return {
      venueKind: venueTypes.validKind(w.venueKind),
      id: w.id,
      name: w.displayName || w.windowName,
      windowName: w.windowName,
      venueId: w.venueId,
      venueName: w.venueName,
      floor: w.floor,
      campusId: w.campusId,
      photoFile: w.photoFile || '',
      activity: activitiesEnabled && browse.hasActivity(w) ? w.activity : null,
      ...(ratingsEnabled ? ratings.visible(w.rating, 'window') : { score: null, count: 0 }),
    };
  }
  async function windowCatalog(event) {
    const campusId = whereCampus(event.campusId),
      venueId = key(event.venueId),
      floor = text(event.floor);
    if (!venueId || (floor && !floors.has(floor))) throw Error('请选择餐厅和楼层');
    const f = browse.filters(event),
      base = { campusId, venueId, ...(floor ? { floor } : {}) };
    const all = [];
    let cursor;
    for (let i = 0; i < 20; i++) {
      const batch = await store.list('windows', base, { limit: 100, cursor });
      all.push(...batch.filter((w) => !w.archived));
      if (batch.length < 100) break;
      cursor = batch.at(-1).id;
      if (i === 19) throw Error('窗口较多，请选择具体楼层');
    }
    const floorOrder = ['地下一楼', '一楼', '二楼', '三楼', '四楼', '五楼', '室外'];
    const number = (w) => {
      const n = w.windowName.match(/^(\d+)/);
      return n ? Number(n[1]) : Infinity;
    };
    all.sort(
      (a, b) =>
        floorOrder.indexOf(a.floor) - floorOrder.indexOf(b.floor) ||
        number(a) - number(b) ||
        a.windowName.localeCompare(b.windowName, 'zh-CN') ||
        a.id.localeCompare(b.id)
    );
    const start = event.after ? Math.max(0, all.findIndex((w) => w.id === event.after) + 1) : 0;
    const page = splitPage(all.slice(start, start + 25), 24),
      visible = [];
    for (const w of page.items) {
      if (w.archived) continue;
      const out = windowPublic(w);
      if (f.activityOnly && !out.activity) continue;
      if (f.minScore && (out.score === null || out.score < f.minScore)) continue;
      const windowMatch = !f.query || browse.normalized(w.displayName || w.windowName).includes(f.query);
      let found = windowMatch && !f.price && !f.category;
      if (!found) {
        let cursor;
        for (let i = 0; i < 30; i++) {
          const ds = await store.list(
            'dishes',
            { campusId, venueId, floor: w.floor, windowName: w.windowName },
            { limit: 100, cursor, contains: windowMatch ? '' : f.query }
          );
          if (ds.some((d) => browse.matchesDish(d, { ...f, query: windowMatch ? '' : f.query }))) {
            found = true;
            break;
          }
          if (ds.length < 100) break;
          cursor = ds.at(-1).id;
        }
      }
      if (found) visible.push(out);
    }
    return { items: await photos(visible), next: page.next };
  }
  async function adminCatalog(event) {
    await signedIn();
    if (!admin) throw Error('仅管理员可维护菜单');
    const op = event.op;
    if (op === 'deleteWindow') {
      if (studentView || !scope) throw Error('请在管理员视角选择校区');
      return store.transaction(async tx => {
        const w = await tx.get('windows', key(event.id));
        if (!w || w.campusId !== scope || (w.displayName || w.windowName) !== event.confirmName)
          throw Error('窗口已变化，请刷新后重试');
        if (venueTypes.standalone(w.venueKind)) throw Error('独立门店请在场所中维护');
        const claim = await tx.get('merchantClaims', w.id);
        if (claim?.owner || claim?.owners?.length) throw Error('请先解除窗口工作人员认证');
        const filter = {campusId:scope,venueId:w.venueId,floor:w.floor,windowName:w.windowName};
        if ((await tx.list('submissions',{...filter,status:'processing'},{limit:1})).length)
          throw Error('菜单正在写入，请完成后再删除');
        const slots = await tx.list('plans',{...filter,type:'window-number'},{limit:2});
        const dishes = [];
        let cursor;
        do {
          const rows = await tx.list('dishes',{windowId:w.id},{limit:100,cursor});
          if (rows.some(row=>row.campusId!==scope || !row.id)) throw Error('菜品归属异常');
          dishes.push(...rows);
          cursor = rows.length===100 ? rows[99].id : null;
        } while(cursor);
        for (const dish of dishes) await tx.remove('dishes',dish.id);
        for (const slot of slots) await tx.remove('plans',slot.id);
        await tx.remove('windows',w.id);
        const rid = id();
        await tx.put('revisions',rid,{id:rid,campusId:scope,targetId:w.id,name:event.confirmName,
          actorId,action:op,deletedDishes:dishes.length,createdAt:Date.now()});
        return {ok:true,deletedDishes:dishes.length};
      });
    }
    if (!['addWindow', 'addDish', 'archiveWindow', 'archiveDish'].includes(op)) throw Error('无效操作');
    if (op.startsWith('archive'))
      return store.transaction(async (tx) => {
        const collection = op === 'archiveWindow' ? 'windows' : 'dishes',
          target = await tx.get(collection, key(event.id));
        if (!target) throw Error('记录不存在');
        if (target.archived) return { ok: true };
        await tx.put(collection, target.id, {
          ...target,
          archived: true,
          archivedAt: Date.now(),
          archivedBy: actorId,
        });
        const rid = id();
        await tx.put('revisions', rid, {
          id: rid,
          campusId: target.campusId,
          targetId: target.id,
          name: target.displayName || target.name || target.windowName,
          action: op,
          actorId,
          createdAt: Date.now(),
        });
        return { ok: true };
      });
    const campusId = whereCampus(event.campusId),
      venueId = key(event.venueId),
      floor = text(event.floor);
    const venue = (await allVenues(campusId)).find((v) => v.id === venueId);
    if (!venue || !floors.has(floor) || !venue.floors.includes(floor))
      throw Error('请选择有效餐厅及楼层');
    if (venueTypes.standalone(venue.kind) && (op === 'addWindow' || event.windowName !== venue.name))
      throw Error('独立门店请直接维护项目');
    const windowName = text(event.windowName),
      windowId = hash([venueId, floor, windowName].join('\n'));
    if (!windowName) throw Error('请输入窗口名称');
    const name = op === 'addDish' ? text(event.name) : '',
      price = op === 'addDish' ? money(event.price) : null;
    if (op === 'addDish' && !name) throw Error('请输入菜名');
    if (moderation) await moderation([windowName, name].filter(Boolean).join(' '));
    return store.transaction(async (tx) => {
      const w = await tx.get('windows', windowId);
      if (op === 'addDish' && (!w || w.archived)) throw Error('请先添加窗口');
      if (op === 'addWindow') {
        if (w && !w.archived) return { ok: true, id: windowId };
        if (w?.changeType) throw Error('该窗口已有变迁记录，请使用新名称');
        await checkNumber(tx,{campusId,venueId,floor,windowName,venueKind:venue.kind});
        await tx.put('windows', windowId, {
          ...w,
          id: windowId,
          campusId,
          venueId,
          venueName: venue.name,
          venueKind: venue.kind,
          floor,
          windowName,
          archived: false,
        });
      } else {
        const dishId = hash(windowId + '\n' + searchText(name)),
          old = await tx.get('dishes', dishId);
        if (old && !old.archived) throw Error('该菜品已存在');
        await tx.put('dishes', dishId, {
          ...old,
          id: dishId,
          campusId,
          venueId,
          venueName: venue.name,
          venueKind: venue.kind,
          floor,
          windowName,
          windowId,
          name,
          price,
          photoFile: old?.photoFile || '',
          version: (old?.version || 0) + 1,
          archived: false,
          updatedAt: Date.now(),
          search: [name, venue.name, floor, windowName].map(searchText).join(' '),
        });
      }
      const rid = id();
      await tx.put('revisions', rid, {
        id: rid,
        campusId,
        targetId: windowId,
        action: op,
        name: name || windowName,
        actorId,
        createdAt: Date.now(),
      });
      return { ok: true, id: windowId };
    });
  }
  async function readDishes(event) {
    const campusId = whereCampus(event.campusId);
    const venueId = key(event.venueId);
    const floor = text(event.floor);
    const windowName = text(event.window);
    const query = searchText(event.query);
    const f = browse.filters(event);
    const base = { campusId, ...(venueId ? { venueId } : {}), ...(floor ? { floor } : {}) };
    const where = { ...base, ...(windowName ? { windowName } : {}) };
    const pageSize = 24;
    const options = { limit: pageSize + 1, cursor: key(event.after), contains: query };
    const rows = event.namesOnly===true ? [] : await store.list('dishes', where, options);
    const { items, next } = splitPage(rows, pageSize);
    const visible = [];
    const cache = new Map();
    const ids=[...new Set(items.filter(x=>!x.archived&&x.windowId).map(x=>x.windowId))];
    for(let i=0;i<ids.length;i+=6)await Promise.all(ids.slice(i,i+6).map(async id=>cache.set(id,await store.get('windows',id))));
    for (const d of items) {
      if (d.archived || (event.foodOnly && !venueTypes.food(d.venueKind))) continue;

      const w = cache.get(d.windowId),
        pd = publicDish(d);
      if (
        !w?.archived &&
        browse.matchesDish(d, f) &&
        (!f.minScore || (pd.score !== null && pd.score >= f.minScore)) &&
        (!f.activityOnly || (activitiesEnabled && browse.hasActivity(w)))
      )
        visible.push({ ...d, windowLabel: w?.displayName || d.windowName });
    }
    let windows = [];
    if (venueId && !event.skipWindowList) {
      let cursor;
      for (let i = 0; i < 20; i++) {
        const places = await store.list('windows', base, { limit: 100, cursor });
        windows.push(...places.filter((item) => !item.archived).map((item) => item.windowName));
        if (places.length < 100) break;
        cursor = places.at(-1).id;
      }
    }
    return { items: await photos(visible.map(publicDish)), next, windows };
  }
  async function createSubmission(event) {
    const user = await signedIn();
    const kind = event.kind;
    if (kind==='windowChange') return require('./changes').propose(event,{operationKey:operationKey(event),user,actorId,admin,hash,id,store,whereCampus,text,moderation});
    if (
      ![
        'correction',
        'menu',
        'venue',
        'floor',
        'window',
        'windowEdit',
        'photo',
        'merchant',
        'activity',
        'windowPhoto',
      ].includes(kind)
    )
      throw Error('请选择上传类型');
    const dish = kind === 'photo' && (await store.get('dishes', key(event.dishId)));
    if (kind === 'photo' && !(await activeDish(dish))) throw Error('这道菜已不可查看');
    const campusId = whereCampus(dish ? dish.campusId : event.campusId);
    const venueIdInput = key(event.venueId);
    const knownVenues = await allVenues(campusId);
    const existing =
      knownVenues.find((venue) => venue.id === venueIdInput) ||
      (kind === 'venue' ? knownVenues.find((v) => venueKey(v.name) === venueKey(event.venueName)) : null);
    if (
      kind === 'venue' &&
      (existing || knownVenues.some((v) => venueKey(v.displayName) === venueKey(event.venueName)))
    )
      throw Error('该食堂已存在，请选择新增楼层或窗口');
    if (!dish && kind !== 'venue' && !existing) throw Error('请选择已收录的食堂，不要重复创建');
    const venueName = dish ? dish.venueName : existing?.name || text(event.venueName);
    const venueId = dish ? dish.venueId : existing?.id || hash(campusId + '\n' + searchText(venueName));
    if(kind==='venue'&&(await store.get('venues',venueId))?.archived)throw Error('场所已下架，请联系主管理员恢复');
    const venueKind = existing?.kind || venueTypes.validKind(event.venueKind);
    const floor = dish ? dish.floor : venueTypes.standalone(venueKind) ? '室外' : text(event.floor);
    const windowName = dish
      ? dish.windowName
      : venueTypes.standalone(venueKind)
        ? venueName
        : text(event.windowName);
    if (venueTypes.standalone(venueKind) && ['floor', 'window', 'windowEdit'].includes(kind))
      throw Error('独立门店无需新增楼层或窗口');
    let correction = null;
    if (kind === 'correction') {
      const field = event.field;
      const label = text(event.label, 32);
      if (!['venue', 'floor', 'window'].includes(field) || !label) throw Error('请输入更正后的名称');
      if (!existing.floors.includes(floor)) throw Error('楼层不存在');
      if (venueTypes.standalone(venueKind) && field !== 'venue') throw Error('独立门店只需更正店名');
      if (field === 'window') {
        const w = await store.get('windows', hash([venueId, floor, windowName].join('\n')));
        if (!w || w.archived) throw Error('窗口不存在');
      }
      if (!moderation) throw Error('文字安全检查不可用');
      await moderation(label);
      correction = { field, label };
    }
    const contact = kind === 'merchant' ? text(event.contact, 48) : '';
    const fileID = ['venue', 'floor', 'correction', 'activity'].includes(kind)
      ? ''
      : text(event.fileID, 300);
    const coverFileID = kind === 'menu' ? text(event.coverFileID, 300) : '';
    const remark = text(event.remark, 300);
    if (kind === 'merchant' && !fileID) throw Error('请上传窗口内部向外的照片');
    if (!venueName || !floors.has(floor)) throw Error('请填写场所和楼层');
    if (
      ['menu', 'merchant', 'window', 'windowEdit', 'windowPhoto', 'activity'].includes(kind) &&
      !windowName
    )
      throw Error('请填写窗口或门店名称');
    if (['merchant', 'activity', 'windowPhoto'].includes(kind) && !existing)
      throw Error('请选择已收录场所');
    if (
      roleFor(user) === 'merchant' &&
      kind === 'menu' &&
      (user.venueId !== venueId || user.floor !== floor || user.windowName !== windowName)
    ) {
      throw Error('认证商家仅可更新自己窗口的菜单');
    }
    const deletedIds =
      kind === 'menu' && Array.isArray(event.deletedIds)
        ? [...new Set(event.deletedIds.map(key).filter(Boolean))]
        : [];
    const rows = kind === 'menu' ? menuRows(event.rows, deletedIds.length > 0 || !!fileID) : [];
    if (deletedIds.length > 300) throw Error('删除项过多');
    if (
      rows.some((r) => r.dishId && deletedIds.includes(r.dishId)) ||
      new Set(rows.filter((r) => r.dishId).map((r) => r.dishId)).size !==
        rows.filter((r) => r.dishId).length
    )
      throw Error('菜品修改与删除冲突');
    if (['window', 'merchant', 'activity', 'menu'].includes(kind) && !existing.floors.includes(floor))
      throw Error('请先通过共建新增该楼层');
    if (
      user.approvedMerchant &&
      !admin &&
      ['menu', 'windowEdit', 'windowPhoto'].includes(kind) &&
      (user.venueId !== venueId || user.floor !== floor || user.windowName !== windowName)
    )
      throw Error('仅可修改自己窗口');
    const windowId = hash([venueId, floor, windowName].join('\n'));
    if (event.expectedWindow) {
      const pinned=await store.get('windows',windowId);
      if(!pinned||pinned.archived||pinned.id!==event.expectedWindow||pinned.campusId!==campusId)
        throw Error('窗口已变化，请返回重选');
    }
    if (kind === 'floor' && existing.floors.includes(floor)) throw Error('该楼层已存在');
    if (kind === 'window' && (!existing.floors.includes(floor) || (await store.get('windows', windowId))))
      throw Error('请先添加楼层，或选择已有窗口进行修改');
    if (kind === 'windowEdit' && !(await store.get('windows', windowId))) throw Error('请选择已有窗口');
    if (kind === 'menu' && (deletedIds.length || rows.some((r) => r.dishId))) {
      for (const did of [...deletedIds, ...rows.map((r) => r.dishId).filter(Boolean)]) {
        const d = await store.get('dishes', did);
        if (!d || d.windowId !== windowId || d.archived) throw Error('修改的菜品不属于当前窗口');
      }
    }
    if (kind === 'windowPhoto') {
      const w = await store.get('windows', windowId);
      if (!w || w.archived || w.campusId !== campusId) throw Error('窗口不存在');
      if (
        user.approvedMerchant &&
        !admin &&
        (user.venueId !== venueId || user.floor !== floor || user.windowName !== windowName)
      )
        throw Error('仅可修改自己窗口的主图');
    }
    const dates =
      kind === 'activity'
        ? {
            ...browse.activityDates(event.activityStart, event.activityEnd),
            startOnApproval: !event.activityStart,
            endDefault: !event.activityEnd,
          }
        : {};
    const activityTitle = kind === 'activity' ? text(event.activityTitle, 60) : '';
    const activityBody = kind === 'activity' ? text(event.activityBody, 500) : '';
    if (kind === 'activity' && !activitiesEnabled) throw Error('活动功能暂未开放');
    if (
      kind === 'activity' &&
      (!activityTitle ||
        !activityBody ||
        !windowName ||
        (!admin &&
          (!user.approvedMerchant ||
            user.venueId !== venueId ||
            user.floor !== floor ||
            user.windowName !== windowName)))
    )
      throw Error('仅认证窗口可提交完整活动预告');
    if (fileID) {
      const ticket = await ownedFile(fileID);
      if (
        media.upload &&
        ticket.purpose !== (kind === 'window' || kind === 'windowEdit' ? 'windowPhoto' : kind)
      )
        throw Error('图片用途不匹配，请重新上传');
      await media.check(fileID);
    }
    if (coverFileID && coverFileID!==fileID) {
      const t = await ownedFile(coverFileID);
      if (media.upload && t.purpose !== 'windowPhoto') throw Error('封面用途不匹配');
      await media.check(coverFileID);
    }
    if (moderation) {
      const parts = [
        venueName,
        windowName,
        activityTitle,
        activityBody,
        remark,
        ...rows.map((r) => r.name),
      ].filter(Boolean);
      for (let i = 0; i < parts.length; i += 30) await moderation(parts.slice(i, i + 30).join(' '));
    }
    if (
      !['correction', 'menu', 'venue', 'floor', 'window', 'windowEdit', 'activity'].includes(kind) &&
      !fileID
    )
      throw Error('请上传照片');
    let submissionId = id();
    await store.transaction(async (tx) => {
      const primary=fileID || coverFileID;
      if (primary) {
        const ticket = await ownedFile(primary, tx);
        if (ticket.submissionId) {
          submissionId = ticket.submissionId;
          return;
        }
        await tx.put('uploads', ticket.id, { ...ticket, submissionId });
      }
      await tx.put('submissions', submissionId, {
        id: submissionId,
        owner: actorId,
        ...(operationKey(event)?{operationKey:operationKey(event)}:{}),
        createdAt: Date.now(),
        status: 'pending',
        kind,
        campusId,
        venueId,
        venueName,
        venueKind,
        floor,
        windowName,
        contact,
        ...(correction ? { correction } : {}),
        rows,
        deletedIds,
        fileID,
        coverFileID,
        remark,
        activityTitle,
        activityBody,
        ...(kind==='activity' && admin ? {adminOrigin:true} : {}),
        ...dates,
        revision: 1,
        dishId: dish ? dish.id : '',
        title: activityTitle || (dish ? dish.name : windowName || venueName),
        location: [venueName, floor, windowName].filter(Boolean).join(' · '),
        note: '',
      });
    });
    return { id: submissionId };
  }
  async function editEntry(entry, edits) {
    if (!edits || typeof edits !== 'object') return entry;
    const next = { ...entry };
    if (
      ['menu', 'venue', 'floor', 'window', 'windowEdit', 'merchant', 'activity', 'windowPhoto'].includes(
        entry.kind
      )
    ) {
      const campusId = whereCampus(edits.campusId || entry.campusId),
        venueName = text(edits.venueName ?? entry.venueName);
      let floor = text(edits.floor ?? entry.floor),
        windowName = text(edits.windowName ?? entry.windowName);
      if (!venueName) throw Error('请填写场所名称');
      const all = await allVenues(campusId);
      const existing =
        all.find((v) => searchText(v.name) === searchText(venueName)) ||
        all.find((v) => venueKey(v.name) === venueKey(venueName));
      if (entry.kind === 'venue' && existing) throw Error('该食堂已存在，请退回并按新增楼层提交');
      if (entry.kind === 'menu' && existing && !existing.floors.includes(floor))
        throw Error('请先新增楼层');
      if (entry.kind !== 'venue' && !existing) throw Error('请选择已收录场所');
      const venueKind = existing?.kind || venueTypes.validKind(edits.venueKind || entry.venueKind);
      if (venueTypes.standalone(venueKind)) {
        floor = '室外';
        windowName = existing?.name || venueName;
        if (['floor', 'window', 'windowEdit'].includes(entry.kind)) throw Error('独立门店无需楼层或窗口');
      }
      if (!floors.has(floor) || (!['venue', 'floor'].includes(entry.kind) && !windowName))
        throw Error('请填写有效楼层及窗口');
      Object.assign(next, {
        campusId,
        venueName: existing?.name || venueName,
        venueId: existing?.id || hash(campusId + '\n' + searchText(venueName)),
        venueKind,
        floor,
        windowName,
        location: [venueName, floor, windowName].filter(Boolean).join(' · '),
        title: windowName || venueName,
      });
    }
    if (entry.kind === 'menu' && Array.isArray(edits.deletedIds))
      next.deletedIds = [...new Set(edits.deletedIds.map(key).filter(Boolean))];
    if (entry.kind === 'menu' && edits.rows)
      next.rows = menuRows(edits.rows, Boolean(next.deletedIds?.length));
    if (edits.remark !== undefined) next.remark = text(edits.remark, 300);
    if (entry.kind === 'activity') {
      next.activityTitle = text(edits.activityTitle ?? entry.activityTitle, 60);
      next.activityBody = text(edits.activityBody ?? entry.activityBody, 500);
      next.title = next.activityTitle;
      if (!next.activityTitle || !next.activityBody) throw Error('请填写活动标题和内容');
      if (edits.activityStart || edits.activityEnd)
        Object.assign(next, browse.activityDates(edits.activityStart, edits.activityEnd));
    }
    if (
      ['menu', 'photo', 'merchant', 'windowPhoto', 'window', 'windowEdit'].includes(entry.kind) &&
      edits.replacementFileID
    ) {
      const fileID = text(edits.replacementFileID, 300),
        t = await ownedFile(fileID);
      if (
        media.upload &&
        t.purpose !== (['window', 'windowEdit'].includes(entry.kind) ? 'windowPhoto' : entry.kind)
      )
        throw Error('替换图片用途不匹配');
      await media.check(fileID);
      next.fileID = fileID;
      if (entry.kind === 'menu') next.coverFileID = '';
    }
    if (entry.kind === 'photo' && edits.dishId && edits.dishId !== entry.dishId) {
      const d = await store.get('dishes', key(edits.dishId));
      if (!d) throw Error('目标菜品不存在');
      Object.assign(next, {
        dishId: d.id,
        title: d.name,
        campusId: d.campusId,
        venueId: d.venueId,
        venueName: d.venueName,
        floor: d.floor,
        windowName: d.windowName,
        location: [d.venueName, d.floor, d.windowName].join(' · '),
      });
    }
    // A review is the student's opinion. Do not silently rewrite their score/comment.
    if (moderation) {
      const parts = [
        next.venueName,
        next.windowName,
        next.activityTitle,
        next.activityBody,
        next.remark,
        ...(next.rows || []).map((r) => r.name),
      ].filter(Boolean);
      for (let i = 0; i < parts.length; i += 30) await moderation(parts.slice(i, i + 30).join(' '));
    }
    return {
      ...next,
      original:
        entry.original ||
        JSON.parse(
          JSON.stringify({
            campusId: entry.campusId,
            venueId: entry.venueId,
            venueName: entry.venueName,
            venueKind: entry.venueKind,
            floor: entry.floor,
            windowName: entry.windowName,
            rows: entry.rows,
            dishId: entry.dishId,
            activityTitle: entry.activityTitle,
            activityBody: entry.activityBody,
            remark: entry.remark,
            deletedIds: entry.deletedIds,
          })
        ),
      editedBy: actorId,
    };
  }
  async function reviewMenu(event, initial) {
    const submissionId = initial.id;
    if (initial.status === 'pending') {
      const edited = await editEntry(initial, event.edits);
      if(!edited.rows.length && !edited.deletedIds?.length) throw Error('请先补录菜单');
      const targetWindowId = hash([edited.venueId, edited.floor, edited.windowName].join('\n'));
      const deleted = edited.deletedIds || [];
      const edits = edited.rows.map((r) => r.dishId).filter(Boolean);
      if (
        deleted.length > 300 ||
        new Set(edits).size !== edits.length ||
        edits.some((x) => deleted.includes(x))
      )
        throw Error('菜品修改与删除冲突');
      for (const did of [...edits, ...deleted]) {
        const d = await store.get('dishes', did);
        if (!d || d.windowId !== targetWindowId || d.archived)
          throw Error('菜品不存在或不属于当前窗口，请核对');
      }
      await store.transaction(async (tx) => {
        const current = await tx.get('submissions', submissionId);
        if (current.status !== 'pending' || (current.revision || 0) !== (initial.revision || 0))
          throw Error('记录已变化，请刷新');
        await checkNumber(tx,edited);
        await tx.put('submissions', submissionId, {
          ...edited,
          status: 'processing',

          processed: 0,
          changed: false,
          note: text(event.note, 100),
          reviewedBy: actorId,
          reviewStartedAt: Date.now(),
        });
      });
    }
    // Small transactions keep PG session duration bounded. A retry resumes at the durable cursor.
    let result;
    for (let step = 0; step < 8; step++) {
      result = await store.transaction(async (tx) => {
        const e = await tx.get('submissions', submissionId);
        if (e.status === 'approved')
          return {
            ok: true,
            processed: e.rows.length + (e.deletedIds || []).length,
            total: e.rows.length + (e.deletedIds || []).length,
          };
        if (e.status !== 'processing') throw Error('记录不可继续');
        const { campusId, venueId, venueName, venueKind, floor, windowName } = e,
          windowId = hash([venueId, floor, windowName].join('\n'));
        let changed = e.changed;
        const n = e.processed || 0;
        if (n === 0) {
          const place = (await tx.get('venues', venueId)) || seed.find((x) => x.id === venueId);
          if(place?.archived)throw Error('场所已下架');
          await tx.put('venues', venueId, {
            ...place,
            id: venueId,
            campusId,
            name: venueName,
            kind: venueKind,
            floors: [...new Set([...(place?.floors || []), floor])],
            approved: true,
          });
          const old = await tx.get('windows', windowId);
          if (old?.archived) throw Error('窗口已下架，请先恢复');
          if (!old?.photoFile && e.coverFileID) e.coverUsed = true;
          await tx.put('windows', windowId, {
            ...old,
            id: windowId,
            campusId,
            venueId,
            venueName,
            venueKind,
            floor,
            windowName,
            photoFile: old?.photoFile || e.coverFileID || '',
          });
        }
        const row = e.rows[n];
        if (row) {
          const dishId = row.dishId || hash(windowId + '\n' + searchText(row.name)),
            previous = await tx.get('dishes', dishId);
          if (row.dishId && (!previous || previous.windowId !== windowId))
            throw Error('菜品不属于当前窗口');
          if (previous?.archived) throw Error('菜品已下架，请先恢复');
          if (!previous || previous.price !== row.price || previous.name !== row.name) {
            changed = true;
            const version = (previous?.version || 0) + 1,
              rid = hash(submissionId + '\n' + dishId);
            await tx.put('revisions', rid, {
              id: rid,
              dishId,
              submissionId,
              campusId,
              old: previous
                ? { name: previous.name, price: previous.price, version: previous.version || 0 }
                : null,
              next: { name: row.name, price: row.price, version },
              createdAt: Date.now(),
            });
            await tx.put('dishes', dishId, {
              ...previous,
              id: dishId,
              campusId,
              venueId,
              venueName,
              venueKind,
              floor,
              windowName,
              windowId,
              name: row.name,
              price: row.price,
              photoFile: previous?.photoFile || '',
              updatedAt: Date.now(),
              version,
              search: [row.name, venueName, floor, windowName].map(searchText).join(' '),
            });
          }
        }
        const deleted = e.deletedIds || [];
        if (!row && deleted[n - e.rows.length]) {
          const did = deleted[n - e.rows.length],
            d = await tx.get('dishes', did);
          if (!d || d.windowId !== windowId) throw Error('删除的菜品不属于当前窗口');
          if (!d.archived) {
            changed = true;
            const rid = hash(submissionId + '\n' + did);
            await tx.put('revisions', rid, {
              id: rid,
              action: 'archiveDish',
              campusId,
              name: d.name,
              targetId: did,
              submissionId,
              createdAt: Date.now(),
            });
            await tx.put('dishes', did, { ...d, archived: true, updatedAt: Date.now() });
          }
        }
        const total = e.rows.length + deleted.length,
          processed = Math.min(n + 1, total),
          done = processed === total;
        if (done && changed) {
          const rankId = hash(campusId + '\n' + e.owner),
            rank = await tx.get('ranking', rankId);
          await tx.put('ranking', rankId, {
            id: rankId,
            campusId,
            name: '饭友 ' + e.owner.slice(0, 4).toUpperCase(),
            count: (rank?.count || 0) + 1,
          });
        }
        await tx.put('submissions', submissionId, {
          ...e,
          processed,
          changed,
          publishedWindow: windowId,
          status: done ? 'approved' : 'processing',
          ...(done ? { reviewedAt: Date.now() } : {}),
        });
        return { ok: true, more: !done, processed, total };
      });
      if (!result.more) break;
    }
    return result;
  }
  async function checkNumber(tx,e){
    const match=e.windowName?.match(/^0*(100|[1-9]\d?)(?=号|[.．、 ·-]|$)/);
    if(!match || e.venueKind!=='食堂')return;
    const filter={campusId:e.campusId,venueId:e.venueId,floor:e.floor};
    const slot=hash(['number',e.venueId,e.floor,match[1]].join('/'));
    const reserved=await tx.get('plans',slot);
    if(reserved?.windowName&&reserved.windowName!==e.windowName){
      const prior=await tx.get('windows',hash([e.venueId,e.floor,reserved.windowName].join('\n')));
      if(!prior||!prior.archived)throw Error('该楼层的窗口编号已使用');
    }
    let cursor;
    do{
      const rows=await tx.list('windows',filter,{cursor,limit:100});
      if(rows.some(w=>!w.archived&&w.windowName!==e.windowName&&w.windowName?.match(/^0*(100|[1-9]\d?)(?=号|[.．、 ·-]|$)/)?.[1]===match[1]))throw Error('该楼层的窗口编号已使用');
      cursor=rows.length===100?rows[99].id:null;
    }while(cursor);
    await tx.put('plans',slot,{id:slot,type:'window-number',...filter,windowName:e.windowName});
  }
  async function review(event) {
    await signedIn();
    if (!admin) throw Error('仅管理员可以审核');
    const verdict = event.verdict;
    if (!['approved', 'rejected'].includes(verdict)) throw Error('请选择审核结果');
    const submissionId = key(event.id);
    const initial = await store.get('submissions', submissionId);
    if (!initial) throw Error('记录不存在');
    if (
      initial.kind === 'menu' &&
      verdict === 'approved' &&
      initial.status === 'approved' &&
      initial.processed === initial.rows.length + (initial.deletedIds || []).length &&
      event.resume === true
    )
      return { ok: true, processed: initial.processed, total: initial.processed };
    if (
      initial.kind === 'menu' &&
      verdict === 'approved' &&
      ['pending', 'processing'].includes(initial.status)
    )
      return reviewMenu(event, initial);
    const edited =
      verdict === 'approved' &&
      !['report', 'correction', 'windowChange'].includes(initial.kind) &&
      initial.status === 'pending'
        ? await editEntry(initial, event.edits)
        : initial;
    await store.transaction(async (tx) => {
      const current = await tx.get('submissions', submissionId);
      const entry = { ...edited };
      if (!current || current.status !== 'pending' || (current.revision || 0) !== (initial.revision || 0))
        throw Error('此记录已经处理或已更新');
      if (!entry || entry.status !== 'pending') throw Error('此记录已经处理');
      if (entry.kind === 'rating' && Number(event.revision) !== entry.revision)
        throw Error('评价已更新，请刷新后审核');
      if (verdict === 'approved') {
        let changed = false;
        const { kind, campusId, venueId, venueName, venueKind, floor, windowName } = entry;
        if(['merchant','window'].includes(kind))await checkNumber(tx,entry);
        if (kind === 'windowChange') {
          await require('./changes').approve(tx,entry,{actorId,hash,id});
          changed=true;
        }
        if (kind === 'correction') {
          const { field, label } = entry.correction;
          const wid = hash([venueId, floor, windowName].join('\n'));
          const isWindow = field === 'window',
            key = isWindow ? wid : venueId,
            collection = isWindow ? 'windows' : 'venues';
          const target =
            (await tx.get(collection, key)) || (!isWindow && seed.find((v) => v.id === venueId));
          if (!target || target.archived || target.campusId !== campusId) throw Error('对象已不可用');
          const before =
            field === 'floor'
              ? target.floorLabels?.[floor] || floor
              : target.displayName || target.windowName || target.name;
          if (
            field === 'floor' &&
            target.floors.some((f) => f !== floor && (target.floorLabels?.[f] || f) === label)
          )
            throw Error('楼层名称重复');
          if (label === before) throw Error('名称未变化，请退回');
          const next =
            field === 'floor'
              ? { floorLabels: { ...target.floorLabels, [floor]: label } }
              : { displayName: label };
          await tx.put(collection, key, { ...target, ...next, ...(!isWindow ? { approved: true } : {}) });
          const rid = id();
          await tx.put('revisions', rid, {
            id: rid,
            action: 'correction',
            campusId,
            targetId: key,
            submissionId: entry.id,
            field,
            before,
            label,
            actorId,
            createdAt: Date.now(),
          });
          changed = true;
        }
        if (kind === 'report') {
          const r = await tx.get('ratings', entry.reviewId);
          if (!r || r.updatedAt !== entry.reportedAt) throw Error('原评价已变更，请退回此举报');
          if (entry.replyId) {
            if (!r.replies?.some(v=>v.id===entry.replyId&&!v.hidden)) throw Error('回复不可见');
            await tx.put('ratings',r.id,{...r,replies:r.replies.map(v=>v.id===entry.replyId?{...v,hidden:true}:v)});
          } else await tx.put('ratings', r.id, { ...r, hidden: true });
        }
        if (kind === 'activity') {
          if (!activitiesEnabled) throw Error('活动功能暂未开放');
          const u = await tx.get('accounts', entry.owner);
          if (!u) throw Error('活动账号已不存在');
          const wid = hash([venueId, floor, windowName].join('\n')),
            w = await tx.get('windows', wid);
          if (w?.archived) throw Error('窗口已下架');
          if (!w && (!u.approvedMerchant || !((c)=>c?.owner===entry.owner||c?.owners?.includes(entry.owner))(await tx.get('merchantClaims', wid))))
            throw Error('窗口不存在');
          if (
            u.approvedMerchant && !entry.adminOrigin &&
            (u.venueId !== venueId || u.floor !== floor || u.windowName !== windowName)
          )
            throw Error('活动与认证窗口不符');
          const start = entry.startOnApproval ? Date.now() : entry.startsAt || Date.now(),
            end = entry.endDefault ? start + 7 * 86400000 : entry.endsAt || start + 7 * 86400000;
          entry.startsAt = start;
          entry.endsAt = end;
          if (end <= Date.now()) throw Error('活动已经结束');
          await tx.put('windows', wid, {
            ...w,
            id: wid,
            campusId,
            venueId,
            venueName,
            venueKind,
            floor,
            windowName,
            activity: {
              id: entry.id,
              title: entry.activityTitle,
              body: entry.activityBody,
              startsAt: start,
              endsAt: end,
            },
          });
        }
        if (kind === 'windowPhoto') {
          const wid = hash([venueId, floor, windowName].join('\n')),
            w = await tx.get('windows', wid);
          if (!w || w.archived || w.campusId !== campusId) throw Error('窗口不存在');
          entry.previousPublicPhoto = w.photoFile || '';
          entry.publishedWindow = wid;
          changed = w.photoFile !== entry.fileID;
          await tx.put('windows', wid, { ...w, photoFile: entry.fileID });
        }
        if (kind === 'rating') {
          const rid = hash(hash(entry.targetKind + '\n' + entry.targetId) + '\n' + entry.owner),
            latest = await tx.get('ratings', rid);
          if (latest && latest.updatedAt > entry.createdAt)
            throw Error('该用户已有更新的评价，请退回旧记录');
          await applyRating(
            tx,
            { kind: entry.targetKind, id: entry.targetId },
            entry.owner,
            entry.score,
            entry.comment,
            entry.anonymous === false ? text(entry.authorName,24) : '', entry.authorAvatar || ''
          );
        }
        if (['venue', 'floor', 'menu'].includes(kind)) {
          const place = (await tx.get('venues', venueId)) || seed.find((item) => item.id === venueId);
          if(place?.archived)throw Error('场所已下架');
          if (kind === 'floor' && !place) throw Error('原食堂不存在');
          if (!place || !place.floors.includes(floor)) changed = true;
          await tx.put('venues', venueId, {
            ...place,
            id: venueId,
            campusId,
            name: venueName,
            kind: venueKind,
            floors: [...new Set([...(place?.floors || []), floor])],
            approved: true,
          });
          if (kind === 'venue' && venueTypes.standalone(venueKind)) {
            const wid = hash([venueId, '室外', venueName].join('\n'));
            const old = await tx.get('windows', wid);
            if (!old)
              await tx.put('windows', wid, {
                id: wid,
                campusId,
                venueId,
                venueName,
                venueKind,
                floor: '室外',
                windowName: venueName,
                photoFile: '',
              });
          }
        }
        if (['window', 'windowEdit'].includes(kind)) {
          const wid = hash([venueId, floor, windowName].join('\n')),
            old = await tx.get('windows', wid);
          if (kind === 'window' && old) throw Error('窗口已存在');
          if (kind === 'windowEdit' && (!old || old.archived)) throw Error('窗口不存在');
          if (entry.fileID || !old) {
            entry.publishedWindow = wid;
            if(entry.fileID)entry.previousPublicPhoto = old?.photoFile || '';
            await tx.put('windows', wid, {
              ...old,
              id: wid,
              campusId,
              venueId,
              venueName,
              venueKind,
              floor,
              windowName,
              photoFile: entry.fileID || old?.photoFile || '',
            });
            changed = true;
          }
        }
        if (kind === 'photo') {
          const dish = await tx.get('dishes', entry.dishId);
          if (!(await activeDish(dish, tx))) throw Error('菜品已不存在');
          entry.previousPublicPhoto = dish.photoFile || '';
          entry.publishedWindow = dish.windowId || '';
          changed = dish.photoFile !== entry.fileID;
          await tx.put('dishes', dish.id, { ...dish, photoFile: entry.fileID });
        }
        if (kind === 'merchant') {
          const user = await tx.get('accounts', entry.owner);
          if (!user) throw Error('申请账号已不存在');
          const claimId = hash([venueId, floor, windowName].join('\n'));
          if (
            user.approvedMerchant &&
            (user.venueId !== venueId || user.floor !== floor || user.windowName !== windowName)
          )
            throw Error('请先解除原窗口认证');
          const restaurant = (await tx.get('venues', venueId)) || seed.find((v) => v.id === venueId);
          if (!restaurant || !restaurant.floors.includes(floor)) throw Error('请先完善场所和楼层');
          const window = await tx.get('windows', claimId);
          if (window?.archived) throw Error('窗口已下架');
          if (!window)
            await tx.put('windows', claimId, {
              id: claimId,
              campusId,
              venueId,
              venueName,
              venueKind: restaurant.kind,
              floor,
              windowName,
              photoFile: '',
            });
          const claim = await tx.get('merchantClaims', claimId);
          const owners = [...new Set([...(claim?.owners||[]),claim?.owner,entry.owner].filter(Boolean))];
          if(owners.length>4) throw Error('该窗口已认证 4 位工作人员');
          await tx.put('merchantClaims', claimId, { id: claimId, owner: owners[0], owners });
          await tx.put('accounts', entry.owner, {
            ...user,
            approvedMerchant: true,
            campusId,
            venueId,
            venueName,
            floor,
            windowName,
          });
        } else if (changed) {
          const rankId = hash(campusId + '\n' + entry.owner);
          const rank = await tx.get('ranking', rankId);
          await tx.put('ranking', rankId, {
            id: rankId,
            campusId,
            name: '饭友 ' + entry.owner.slice(0, 4).toUpperCase(),
            count: (rank?.count || 0) + 1,
          });
        }
      }
      await tx.put('submissions', submissionId, {
        ...entry,
        status: verdict,
        note: text(event.note, 100),
        reviewedBy: actorId,
        reviewedAt: Date.now(),
      });
    });
    return { ok: true };
  }
  async function targetFor(event, tx = store) {
    if (event.kind === 'venue') {
      const vid = key(event.id);
      const target = (await tx.get('venues', vid)) || seed.find((v) => v.id === vid);
      if (
        !target ||
        (scope && target.campusId!==scope) ||
        (!target.approved && !seed.some((v) => v.id === vid)) ||
        venueTypes.standalone(target.kind)
      )
        throw Error('场所不存在');
      return { kind: 'venue', target };
    }
    const kind = event.kind === 'window' ? 'window' : 'dish';
    const target = await tx.get(kind === 'dish' ? 'dishes' : 'windows', key(event.id));
    if (!target || target.archived || (kind === 'dish' && !(await activeDish(target, tx))))
      throw Error('评价对象不存在');
    return { kind, target };
  }
  function publicDish(d) {
    if (!d) return null;
    const { rating, archivedBy, archivedAt, search, ...rest } = d;
    return { ...rest, ...(ratingsEnabled ? ratings.visible(rating, 'dish') : { score: null, count: 0 }) };
  }
  function merchantLabel(user) {
    if (!user?.approvedMerchant) return '';
    const venue = user.venueName || seed.find(v=>v.id===user.venueId)?.name;
    const parts = [...new Set([venue,user.floor,user.windowName].filter(Boolean))];
    return venue || user.windowName ? '商家 · ' + parts.join(' · ') : '';
  }
  function affiliation(user) {
    const label = merchantLabel(user);
    if (user.approvedMerchant && !label) throw Error('请先完善商家认证信息');
    return label ? {merchantLabel:label} : {};
  }
  async function applyRating(tx, event, owner, value, reviewText, authorName = '', avatarFile = '') {
    const { kind, target } = await targetFor(event, tx);
    const user = await tx.get('accounts', owner);
    if (!user) throw Error('评价用户不存在');
    const targetId = target.id,
      aggregateId = hash(kind + '\n' + targetId),
      ratingId = hash(aggregateId + '\n' + owner);
    const previous = await tx.get('ratings', ratingId),
      prior = (await tx.get('ratingStats', aggregateId)) || target.rating;
    const sum = (prior?.sum || 0) - (previous?.latestScore || previous?.score || 0) + value,
      count = (prior?.count || 0) + (previous ? 0 : 1);
    const aggregate = {
      id: aggregateId,
      kind,
      targetId,
      campusId: target.campusId,
      name: target.displayName || target.name || target.windowName,
      location:
        kind === 'venue'
          ? target.kind
          : [target.venueName, target.floor, kind === 'dish' ? target.windowName : '']
              .filter(Boolean)
              .join(' · '),
      sum,
      count,
    };
    const stamp = Math.max(Date.now(), (previous?.latestAt || previous?.updatedAt || 0)+1);
    // Keep old review IDs stable for replies and reports. The original row also tracks the latest vote.
    const append = !!previous;
    const latest = previous?.latestId ? await tx.get('ratings',previous.latestId) : previous;
    const repeatHidden = latest?.hidden && latest.comment === reviewText;
    const reviewId = append ? hash(ratingId+'-'+stamp) : ratingId;
    if(append) await tx.put('ratings',ratingId,{...previous,latestId:reviewId,latestScore:value,latestAt:stamp});
    await tx.put('ratings', reviewId, {
      id: reviewId,
      ...affiliation(user),
      aggregateId,
      owner,
      score: value,
      comment: reviewText,
      anonymous: !authorName,
      ...(authorName ? {authorName} : {}),
      ...(authorName && avatarFile ? {authorAvatar:avatarFile} : {}),
      ...(repeatHidden ? {hidden:true} : {}),
      updatedAt: stamp,
    });
    await tx.put('ratingStats', aggregateId, aggregate);
    await tx.put(kind === 'dish' ? 'dishes' : kind === 'venue' ? 'venues' : 'windows', targetId, {
      ...target,
      ...(kind === 'venue' ? { approved: true } : {}),
      rating: { sum, count },
    });
    return event.action==='publishReviewV2'
      ? {ok:true,reviewId,score:value,anonymous:!authorName,hidden:!!repeatHidden}
      : {ok:true};
  }
  async function rate(event) {
    if (!ratingsEnabled) throw Error('公开评分暂未开放');
    const user = await signedIn();
    const value = event.score;
    if (!Number.isInteger(value) || value < 1 || value > 10) throw Error('请选择1至10分');
    const reviewText = text(event.comment, 300);
    // A public byline always comes from the account, never the request. Old clients remain anonymous.
    const authorName = event.anonymous === false && reviewText ? text(user.name,24) : '';
    if(event.action==='publishReviewV2'){
      if(typeof event.anonymous!=='boolean')throw Error('请选择是否匿名');
      if(reviewText&&!event.anonymous&&!authorName)throw Error('请先在个人资料中填写昵称');
    }
    if (authorName && event.confirmName !== undefined && event.confirmName !== authorName)
      throw Error('昵称有变化，请刷新后发布');
    let avatarFile='';
    if(authorName && event.shareProfile===true && user.avatarFile){
      // Never expose an unchecked private profile photo. An unavailable checker falls back to initials.
      if(user.publicAvatar===user.avatarFile)avatarFile=user.avatarFile;
      else try{if(await media.safePortrait(user.avatarFile))avatarFile=user.avatarFile;}catch{}
    }
    if (reviewText) {
      if (!moderation) throw Error('文字点评尚未接入审核');
      await moderation(reviewText);
      if (authorName) await moderation(authorName);
    }
    return store.transaction(async (tx) => {
      const { kind, target } = await targetFor(event, tx);
      const current = await tx.get('accounts', actorId);
      if (!current || merchantLabel(current)!==merchantLabel(user)) throw Error('工作人员身份已变化，请刷新后重试');
      if (authorName && (current.name!==authorName || (avatarFile&&current.avatarFile!==avatarFile)))throw Error('个人资料已更新，请重新发布');
      if(avatarFile && current.publicAvatar!==avatarFile)await tx.put('accounts',actorId,{...current,publicAvatar:avatarFile});
      if (!requireRatingReview) return applyRating(tx, event, actorId, value, reviewText, authorName,avatarFile);
      const rid = hash(['rating-pending', actorId, kind, target.id].join('\n'));
      const previous = await tx.get('submissions', rid);
      if (previous?.status === 'pending' && previous.score === value && previous.comment === reviewText && (previous.authorName || '') === authorName)
        return { ok: true, pending: true };
      await tx.put('submissions', rid, {
        id: rid,
        owner: actorId,
        createdAt: Date.now(),
        status: 'pending',
        kind: 'rating',
        targetKind: kind,
        targetId: target.id,
        score: value,
        comment: reviewText,
        anonymous: !authorName,
        ...(authorName ? {authorName,authorAvatar:avatarFile} : {}),
        campusId: target.campusId,
        title: target.name || target.windowName,
        location: [target.venueName, target.floor].filter(Boolean).join(' · '),
        note: '',
        revision: (previous?.revision || 0) + 1,
      });
      return { ok: true, pending: true };
    });
  }
  async function ratingDetail(event) {
    if (!ratingsEnabled) return { enabled: false, score: null, count: 0, reviews: [], myScore: 0 };
    const { kind, target } = await targetFor(event);
    const aggregateId = hash(kind + '\n' + target.id),
      [stat,viewer,own] = await Promise.all([
        store.get('ratingStats', aggregateId), account(),
        actorId ? store.get('ratings',hash(aggregateId+'\n'+actorId)) : null
      ]);
    const rows = [];
    let cursor = key(event.after);
    let boundary=cursor?await store.get('ratings',cursor):null;
    if(cursor && boundary?.aggregateId!==aggregateId)throw Error('评价列表已变化，请刷新');
    // Bound reads even when most voters leave no public comment.
    for (let pass = 0; pass < 3; pass++) {
      const batch = await store.list('ratings', { aggregateId }, { limit:50, byTime:true, boundary });
      boundary=batch.at(-1);
      rows.push(...batch.filter(r => r.comment && !r.hidden));
      const tail = batch.at(-1)?.id;
      cursor = batch.length === 50 && tail && tail !== cursor ? tail : null;
      if (!cursor || rows.length) break;
    }
    const mine=own?.latestId?await store.get('ratings',own.latestId):own;
    const handles=[...new Set(rows.filter(r=>r.anonymous===false&&r.authorName&&r.authorAvatar).map(r=>r.authorAvatar))];
    let portraits={};
    if(handles.length)try{portraits=await media.urls(handles);}catch{}
    return {
      enabled: true,
      reviewVersion:2,
      ...ratings.visible(stat || target.rating, kind),
      canRate: true,
      merchantLabel: merchantLabel(viewer),
      replyAs: merchantLabel(viewer) || '匿名同学',
      nextReview: cursor,
      viewerName: viewer?.name || '',
      myScore: own?.latestScore || own?.score || 0,
      myComment: mine?.comment || '',
      myAnonymous: mine?.anonymous !== false || !mine?.authorName,
      myAuthor: mine?.anonymous === false ? mine.authorName || '' : '',
      reviews: rows.map((r) => ({
          id: r.id,
          comment: r.comment,
          score:r.score,
          ...(r.merchantLabel ? {merchantLabel:r.merchantLabel} : {}),
          ...(r.replies?.length ? {replies: ratings.replies(r)} : {}),
          ...(r.anonymous === false && r.authorName ? { author:r.authorName, ...(r.authorAvatar && portraits[r.authorAvatar]?{avatar:portraits[r.authorAvatar]}:{}) } : {}),
          date: new Date(r.updatedAt + 28800000).toISOString().slice(0, 16).replace('T',' '),
        })),
    };
  }
  async function foodRanking(event) {
    if (!ratingsEnabled) return { items: [] };
    const campusId = whereCampus(event.campusId),
      kind = event.kind === 'window' ? 'window' : 'dish';
    const all = [];
    let cursor;
    for (let i = 0; i < 50; i++) {
      const batch = await store.list('ratingStats', { campusId, kind }, { limit: 100, cursor });
      all.push(...batch);
      if (batch.length < 100) break;
      cursor = batch.at(-1).id;
      if (i === 49) throw Error('榜单数据较多，请稍后刷新');
    }
    const visible = [];
    // Resolve only eligible targets. Bounded batches avoid serial reads over an entire campus.
    const rows = all.filter(r => ratings.visible(r,kind).score !== null);
    for (let i = 0; i < rows.length; i += 12) {
      const group = await Promise.all(rows.slice(i,i+12).map(async row => {
        const target = await store.get(kind === 'dish' ? 'dishes' : 'windows', row.targetId);
        if (!target || target.campusId !== campusId || target.archived || !venueTypes.food(target.venueKind)
          || (kind === 'dish' && !(await activeDish(target)))) return null;
        const name = target.displayName || target.name || target.windowName || row.name;
        return { ...row, name, category: target.category || browse.category(name), price: target.price };
      }));
      visible.push(...group.filter(Boolean));
    }
    return event.charts === true ? ratings.charts(visible,kind) : {items: ratings.top(visible,kind)};
  }
  async function replyReview(event) {
    if (!ratingsEnabled || requireRatingReview) throw Error('回复暂未开放');
    const user = await signedIn();
    const comment = text(event.comment,161);
    if (!comment || comment.length > 160) throw Error('请填写 1 至 160 字的回复');
    if (!moderation) throw Error('文字安全检查不可用');
    await moderation(comment);
    return store.transaction(async tx => {
      const {kind, target} = await targetFor(event,tx);
      const review = await tx.get('ratings', key(event.reviewId));
      if (!review?.comment || review.hidden || review.aggregateId !== hash(kind + '\n' + target.id)
          || review.comment !== event.expectedComment) throw Error('原评价已变化，请刷新后再回复');
      const author = await tx.get('accounts', actorId);
      if (!author || merchantLabel(author) !== merchantLabel(user)) throw Error('身份已变化，请刷新后重试');
      const existing = review.replies || [];
      if (existing.some(r => r.owner === actorId && r.comment === comment)) throw Error('已经回复过这句话');
      if (existing.length >= 20) throw Error('这条评价的回复已满');
      const at = Date.now();
      if (existing.some(r => r.owner === actorId && at-r.at < 15000)) throw Error('稍等一下再回复');
      const next = {...review,replies:existing.concat({id:id(),owner:actorId,at,comment,staff:!!author.approvedMerchant,...affiliation(author)})};
      await tx.put('ratings',review.id,next);
      return { replies: ratings.replies(next) };
    });
  }
  const dayKey = () => Math.floor((Date.now() + 28800000) / 86400000);
  async function setPlan(event) {
    await signedIn();
    const campusId = whereCampus(event.campusId),
      day = event.day,
      meal = event.meal;
    if (!plans.validDay(day) || !plans.meals.includes(meal)) throw Error('请选择今天的餐次');
    const pid = plans.planKey(hash, actorId, campusId, day, meal);
    return store.transaction(async (tx) => {
      const old = await tx.get('plans', pid);
      const dish = event.dishId ? await tx.get('dishes', key(event.dishId)).catch(e=>{
        if(e.message==='请切换到对应校区')throw Error('菜品不可预约');
        throw e;
      }) : null;
      if (
        event.dishId &&
        (!venueTypes.food(dish?.venueKind) ||
          !(await activeDish(dish, tx)) ||
          dish.campusId !== campusId ||
          !dish.windowId)
      )
        throw Error('菜品不可预约');
      const next = dish
        ? { dishId: dish.id, name: dish.name, windowId: dish.windowId, windowName: dish.windowName }
        : {};
      const adjust = async (w, delta) => {
        if (!w) return;
        const k = hash([campusId, day, meal, w].join('\n'));
        const prev = await tx.get('planCounts', k);
        await tx.put('planCounts', k, {
          id: k,
          campusId,
          day,
          meal,
          windowId: w,
          count: Math.max(0, (prev?.count || 0) + delta),
        });
      };
      if (old?.windowId !== next.windowId) {
        await adjust(old?.windowId, -1);
        await adjust(next.windowId, 1);
      }
      await tx.put('plans', pid, { id: pid, owner: actorId, campusId, day, meal, ...next });
      return { ok: true };
    });
  }
  async function myPlans(event) {
    await signedIn();
    const campusId = whereCampus(event.campusId);
    const day = event.day;
    if (!plans.validDay(day)) throw Error('请选择今天');
    const result = await Promise.all(
      plans.meals.map((m) => store.get('plans', plans.planKey(hash, actorId, campusId, day, m)))
    );
    return {
      items: result
        .filter((x) => x?.dishId)
        .map(({ dishId, name, windowName, meal }) => ({ dishId, name, windowName, meal })),
    };
  }
  async function windowHeat(event) {
    const campusId = whereCampus(event.campusId),
      day = event.day,
      meal = event.meal;
    if (!plans.validDay(day) || !plans.meals.includes(meal)) throw Error('请选择今天的餐次');
    const ws = [],
      counts = {};
    for (const [collection, filter, acc] of [
      ['windows', { campusId }, ws],
      ['planCounts', { campusId, day, meal }, null],
    ]) {
      let cursor;
      for (let i = 0; i < 50; i++) {
        const batch = await store.list(collection, filter, { limit: 100, cursor });
        if (acc) acc.push(...batch);
        else for (const row of batch) counts[row.windowId] = row.count;
        if (batch.length < 100) break;
        cursor = batch.at(-1).id;
      }
    }
    return {
      items: plans.heatRows(
        ws.filter((w) => !w.archived),
        counts
      ),
    };
  }
  function operationKey(event,operation=event.action) {
    if(typeof event.requestKey!=='string'||!/^[a-z0-9]{16,48}$/.test(event.requestKey))return '';
    return hash(['operation',actorId,scope,operation,event.requestKey].join('/'));
  }
  async function operationStatus(event) {
    await signedIn();
    const op=event.operation, k=operationKey(event,op);
    if(!k || !scope)throw Error('请求标识无效');
    if(op==='uploadImage'){
      const t=await store.get('uploads',k);
      if(t?.owner===actorId && t.status==='ready')return {done:true,value:{fileID:'hxfmedia:'+k}};
    }else if(op==='submit'){
      const [s]=await store.list('submissions',{campusId:scope,owner:actorId,operationKey:k},{limit:1});
      if(s && (s.status!=='processing'||Date.now()-s.createdAt>115000) &&
         !(admin && !studentView && s.kind!=='merchant' && s.status==='pending' && Date.now()-s.createdAt<110000))
        return {done:true,value:{id:s.id,status:s.status}};
    }else throw Error('未知请求');
    return {done:false};
  }
  return async function run(event = {}) {
    if(event.action==='operationStatus')return operationStatus(event);
    const settings = require('./settings').settingsService({
      store,
      admin,
      signedIn,
      actorId,
      moderation,
      whereCampus,
      allVenues,
      id,
    });
    if (['checkPlate','startPair','readPair','acceptPair','cancelPair'].includes(event.action))
      return require('./table').table(event,{store,actorId,hash,signedIn,whereCampus});
    if (event.action === 'homeSettings')
      return { ...(await settings.read(event)), ratingsEnabled, activitiesEnabled };
    if (event.action === 'adminSettings') return settings.read(event);
    if (event.action === 'saveSettings') return settings.save(event);
    if (event.action === 'searchWindows') {
      const campusId = whereCampus(event.campusId),
        q = browse.normalized(text(event.query));
      if (!q) return { items: [], next: null };
      let cursor = key(event.after);
      const items = [];
      for (let i = 0; i < 5; i++) {
        const rows = await store.list('windows', { campusId }, { limit: 100, cursor });
        for (const w of rows) {
          cursor = w.id;
          if (
            !w.archived &&
            !venueTypes.standalone(w.venueKind) &&
            browse.normalized(w.displayName || w.windowName).includes(q)
          )
            items.push(windowPublic(w));
          if (items.length === 12) return { items: await photos(items), next: cursor };
        }
        if (rows.length < 100) return { items: await photos(items), next: null };
      }
      return { items: await photos(items), next: cursor };
    }
    if (event.action === 'reportReview') {
      await signedIn();
      const reason = ['广告引流', '人身攻击', '隐私泄露', '其他不当内容'].includes(event.reason)
        ? event.reason
        : '其他不当内容';
      const reviewId = key(event.id);
      return store.transaction(async (tx) => {
        const r = await tx.get('ratings', reviewId);
        if (!r?.comment || r.hidden) throw Error('该评价已不可见');
        const stat = await tx.get('ratingStats', r.aggregateId);
        if (!stat) throw Error('该评价不存在');
        const replyId = key(event.replyId);
        if (replyId && !r.replies?.some(v=>v.id===replyId && !v.hidden)) throw Error('该回复已不可见');
        const rid = hash(['report', actorId, reviewId, r.updatedAt, ...(replyId?[replyId]:[])].join('\n'));
        if (!(await tx.get('submissions', rid)))
          await tx.put('submissions', rid, {
            id: rid,
            kind: 'report',
            owner: actorId,
            reviewId,
            ...(replyId ? {replyId} : {}),
            reportedAt: r.updatedAt,
            status: 'pending',
            createdAt: Date.now(),
            campusId: stat.campusId,
            title: (replyId ? '回复举报 · ' : '评价举报 · ') + stat.name,
            remark: reason,
            revision: 1,
          });
        return { ok: true };
      });
    }
    if(event.action==='impact'){
      await signedIn();
      const s=await store.get('submissions',key(event.id));
      if(!s||s.status!=='approved'||s.owner!==actorId||!['photo','windowPhoto','windowEdit','window','menu'].includes(s.kind))throw Error('无法查看这条贡献');
      const wid=s.publishedWindow||hash([s.venueId,s.floor,s.windowName].join('\n'));
      const w=await store.get('windows',wid);
      const valid=!!w&&!w.archived&&w.campusId===s.campusId;
      const out={windowId:valid?wid:'', changes:[],coverUsed:!!s.coverUsed};
      if(s.kind==='menu'){
        // Menu revisions already describe only changed rows, including the older data format.
        let cursor;
        for(let page=0;page<7;page++){
          const batch=await store.list('revisions',{submissionId:s.id},{limit:100,cursor});
          for(const v of batch)if(v.next||v.action==='archiveDish')out.changes.push({
            id:v.id,name:v.next?.name||v.name||'',before:v.old?.name||'',
            previous:v.old?.price??null,price:v.next?.price??null,
            type:v.action==='archiveDish'?'下架':v.old?'更新':'新增'
          });
          if(batch.length<100||batch.at(-1).id===cursor)break;
          cursor=batch.at(-1).id;
        }
      } else if(valid&&s.fileID){
        const target=s.kind==='photo'?await store.get('dishes',s.dishId):w;
        out.inUse=!!target&&!target.archived&&target.photoFile===s.fileID;
        if(out.inUse && typeof s.previousPublicPhoto==='string'){
          out.first=!s.previousPublicPhoto;
          if(!out.first){
            const urls=await media.urls([s.previousPublicPhoto]);
            out.beforePhoto=urls[s.previousPublicPhoto]||'';
          }
        }
      }
      return out;
    }
    if (event.action === 'myActivity') {
      await signedIn();
      const items=[];
      let cursor,count=0,boundary;
      // Existing ratings have no campusId. Resolve the aggregate before projecting private activity.
      do {
        const rows=await store.list('ratings',{owner:actorId},{limit:50,byTime:true,boundary});
        boundary=rows.at(-1);
        for(let i=0;i<rows.length;i+=10){
          const batch=rows.slice(i,i+10);
          const stats=await Promise.all(batch.map(row=>accountStats(row.aggregateId)));
          stats.forEach((stat,j)=>{
            if(!stat)return;
            count++;
            if(items.length<50){
              const row=batch[j];
              items.push({id:row.id,targetId:stat.targetId,kind:stat.kind,name:stat.name,score:row.score,comment:row.comment});
            }
          });
        }
        const next=rows.at(-1)?.id;
        cursor=rows.length===50&&next!==cursor?next:null;
      }while(cursor);
      return {
        items,count,
        contributions:await store.count('submissions',{owner:actorId,status:'approved',...(scope?{campusId:scope}:{})}),
      };
    }
    if (event.action === 'setPlan') return setPlan(event);
    if (event.action === 'myPlans') return myPlans(event);
    if (event.action === 'windowHeat') return windowHeat(event);
    if (event.action === 'windowCatalog') return windowCatalog(event);
    if (event.action === 'adminCatalog') return adminCatalog(event);
    if (event.action === 'adminHistory') {
      await signedIn();
      if (!admin) throw Error('仅管理员可查看');
      const campusId = whereCampus(event.campusId);
      const page = splitPage(
        await store.list(
          'revisions',
          { campusId },
          { limit: 25, cursor: key(event.after), descending: true }
        ),
        24
      );
      return {
        ...page,
        items: page.items
          .filter((r) => r.action !== 'homeCurrent')
          .map((r) => ({
            id: r.id,
            action: r.action || 'menu',
            date: r.createdAt,
            from: r.old?.name || r.before || '',
            to: r.next?.name || r.label || r.name || '',
            before: typeof r.old?.price === 'number' ? labelPrice(r.old.price) : '',
            after: typeof r.next?.price === 'number' ? labelPrice(r.next.price) : '',
            ref: r.submissionId || '',
            target: r.targetId || r.dishId || '',
          })),
      };
    }
    if (event.action === 'venues') {
      const venues = await allVenues(whereCampus(event.campusId));
      const decorated = await Promise.all(
        venues.map(async (v) => {
          if (!venueTypes.standalone(v.kind)) return v;
          const w = await store.get('windows', hash([v.id, '室外', v.name].join('\n')));
          return w && !w.archived
            ? {
                ...v,
                windowId: w.id,
                photoFile: w.photoFile || '',
                ...(ratingsEnabled ? ratings.visible(w.rating, 'window') : { score: null, count: 0 }),
              }
            : v;
        })
      );
      return photos(decorated);
    }
    if (event.action === 'dishes') return readDishes(event);
    if (event.action === 'dish') {
      const dish = await store.get('dishes', key(event.id));
      if (!(await activeDish(dish))) return { dish: null };
      const w = dish.windowId ? await store.get('windows', dish.windowId) : null;
      return {
        dish: (
          await photos([{ ...publicDish(dish), windowLabel: w?.displayName || dish.windowName }])
        )[0],
      };
    }
    if (event.action === 'random') {
      const where = { campusId: whereCampus(event.campusId) };
      const max = [800, 1200, 1500].includes(event.maxPrice) ? event.maxPrice : 0;
      const count = await store.count('dishes', where);
      if (!count) return { dish: null };
      const offset = Math.floor(Math.random() * count),
        limit = Math.min(120, count);
      const rows = await store.list('dishes', where, {
        limit: Math.min(60, limit, count - offset),
        offset,
      });
      while (rows.length < limit) {
        const pos = (offset + rows.length) % count;
        const more = await store.list('dishes', where, {
          limit: Math.min(60, limit - rows.length, count - pos),
          offset: pos,
        });
        if (!more.length) break;
        rows.push(...more);
      }
      const seen = new Set(Array.isArray(event.exclude) ? event.exclude.slice(0, 12) : [event.exclude]);
      const checked = new Map();
      let fallback = null;
      for (const d of rows) {
        if (
          !venueTypes.food(d.venueKind) ||
          d.archived ||
          (max && (!Number.isFinite(d.price) || d.price > max))
        )
          continue;
        if (d.windowId && !checked.has(d.windowId))
          checked.set(d.windowId, await store.get('windows', d.windowId));
        const w = checked.get(d.windowId);
        if (w?.archived) continue;
        const item = { ...publicDish(d), windowLabel: w?.displayName || d.windowName };
        if (seen.has(d.id)) {
          fallback = fallback || item;
          continue;
        }
        return { dish: (await photos([item]))[0] };
      }
      return { dish: fallback ? (await photos([fallback]))[0] : null };
    }
    if (event.action === 'replyReview') return replyReview(event);
    if (event.action === 'rate' || event.action === 'publishReviewV2') return rate(event);
    if (event.action === 'ratingDetail') return ratingDetail(event);
    if (event.action === 'foodRanking') return foodRanking(event);
    if (event.action === 'venueInfo') {
      const { target } = await targetFor({ ...event, kind: 'venue' });
      return {
        venue: {
          id: target.id,
          name: target.displayName || target.name,
          campusId: target.campusId,
          location: target.kind,
          venueKind: target.kind,
        },
      };
    }
    if (event.action === 'windowInfo') {
      const w = await store.get('windows', key(event.id));
      const v = w ? await store.get('venues', w.venueId) : null;
      const name = venueTypes.standalone(w?.venueKind)
        ? v?.displayName || w?.windowName
        : w?.displayName || w?.windowName;
      return {
        window:
          w && !w.archived
            ? (
                await photos([
                  {
                    ...windowPublic(w),
                    name,
                    location: venueTypes.standalone(w.venueKind)
                      ? w.venueKind
                      : [v?.displayName || w.venueName, v?.floorLabels?.[w.floor] || w.floor]
                          .filter(Boolean)
                          .join(' · '),
                  },
                ])
              )[0]
            : null,
      };
    }
    if (event.action === 'ranking') {
      const rows = await store.list(
        'ranking',
        { campusId: whereCampus(event.campusId) },
        { limit: 50, ranking: true }
      );
      return rows.map(({ id, name, count }) => ({ id, name, count }));
    }
    if (event.action === 'account') { // Account role is presentation only.
      const user = await account();
      return { account: await ownAccount(user) };
    }
    if (event.action === 'login') {
      if (!actorId) throw Error('未获微信身份，请重新打开小程序');
      if (source === 'preview' && !['student', 'merchant', 'admin'].includes(openId.slice(8)))
        throw Error('无效调试身份');
      const user = await store.transaction(async (tx) => {
        const existing = await tx.get('accounts', actorId);
        if (existing) return existing;
        const created = {
          id: actorId,
          name: admin ? '管理员' : pseudonym,
          approvedMerchant: source === 'preview' && openId === 'preview-merchant',
          ...(source === 'preview' && openId === 'preview-merchant'
            ? { venueId: 'beiyuan', venueName: '北苑餐厅', floor: '一楼', windowName: '预览窗口' }
            : {}),
        };
        await tx.put('accounts', actorId, created);
        return created;
      });
      return { account: await ownAccount(user) };
    }
    if (event.action === 'updateProfile') {
      await signedIn();
      const name = text(event.name, 24);
      if (!name) throw Error('请输入昵称');
      if (moderation) await moderation(name);
      const fileID = text(event.fileID, 300);
      if (fileID) {
        const t = await ownedFile(fileID);
        if (t.purpose !== 'avatar') throw Error('图片用途不匹配');
        await media.check(fileID);
      }
      const user = await store.transaction(async (tx) => {
        const u = await tx.get('accounts', actorId);
        const next = { ...u, name, ...(fileID ? { avatarFile: fileID } : {}) };
        await tx.put('accounts', actorId, next);
        return next;
      });
      return { account: await ownAccount(user) };
    }
    if (event.action === 'activities') {
      if (!activitiesEnabled) return { items: [], next: null };
      const campusId = whereCampus(event.campusId);
      const rows = await store.list(
        'submissions',
        { campusId, kind: 'activity', status: 'approved' },
        { limit: 25, descending: true, cursor: key(event.after) }
      );
      const page = splitPage(rows, 24);
      const active = await Promise.all(page.items.map(async e => {
        const w=await store.get('windows',hash([e.venueId,e.floor,e.windowName].join('\n')));
        return !w?.archived;
      }));
      return {
        ...page,
        items: page.items.filter((e,i)=>active[i])
          .filter(
            (e) =>
              (e.startsAt || e.reviewedAt) <= Date.now() &&
              (e.endsAt || e.reviewedAt + 7 * 86400000) > Date.now()
          )
          .map(
            ({
              id,
              activityTitle,
              activityBody,
              location,
              reviewedAt,
              venueId,
              floor,
              windowName,
              endsAt,
              venueKind,
            }) => ({
              id,
              venueKind: venueKind || '食堂',
              title: activityTitle,
              body: activityBody,
              location,
              reviewedAt,
              windowId: hash([venueId, floor, windowName].join('\n')),
              endsAt: endsAt || reviewedAt + 7 * 86400000,
            })
          ),
      };
    }
    if (event.action === 'uploadImage') {
      await signedIn();
      if (!media.upload) throw Error('云端上传未配置');
      if (!['menu', 'photo', 'merchant', 'avatar', 'windowPhoto'].includes(event.purpose))
        throw Error('图片用途无效');
      const image = media.decode(event.image);
      const token = operationKey(event)||id();
      await store.transaction(async (tx) => {
        if(operationKey(event) && await tx.get('uploads',token))throw Error('照片已请求上传');
        if (!admin) {
          const qid = hash('upload\n' + actorId + '\n' + dayKey());
          const q = await tx.get('ocrQuota', qid);
          const uploadLimit=['menu','windowPhoto'].includes(event.purpose)?60:30;
          if ((q?.count || 0) >= uploadLimit) throw Error('今日上传次数达到上限');
          await tx.put('ocrQuota', qid, { id: qid, count: (q?.count || 0) + 1 });
        }
        await tx.put('uploads', token, {
          id: token,
          owner: actorId,
          purpose: event.purpose,
          createdAt: Date.now(),
          status: 'uploading',
        });
      });
      const cloudFileID = await media.upload(token, image);
      await store.put('uploads', token, {
        id: token,
        owner: actorId,
        purpose: event.purpose,
        createdAt: Date.now(),
        status: 'ready',
        cloudFileID,
      });
      return { fileID: 'hxfmedia:' + token };
    }
    if (event.action === 'ticket') {
      if (media.upload) throw Error('请使用新版上传入口');
      await signedIn();
      const token = id();
      await store.transaction(async (tx) => {
        if (!admin) {
          const qid = hash('upload\n' + actorId + '\n' + dayKey());
          const q = await tx.get('ocrQuota', qid);
          if ((q?.count || 0) >= 60) throw Error('今日上传次数达到上限');
          await tx.put('ocrQuota', qid, { id: qid, count: (q?.count || 0) + 1 });
        }
        await tx.put('uploads', token, { id: token, owner: actorId, createdAt: Date.now() });
      });
      return { path: 'incoming/' + token + '.jpg' };
    }
    if (event.action === 'submit') {
      const saved = await createSubmission(event);
      if (!admin || studentView || event.kind === 'merchant' || (event.kind==='menu' && !event.rows?.length && !event.deletedIds?.length)) return saved;
      const entry = await store.get('submissions',saved.id);
      if (!entry || entry.owner !== actorId || entry.kind !== event.kind ||
          !['pending','processing'].includes(entry.status)) return {...saved,status:entry?.status};
      try {
        const result = await review({id:saved.id,verdict:'approved',resume:true});
        return {...saved,status:result.more?'processing':'approved'};
      } catch (error) {
        console.warn('admin-submit',saved.id,error.code||error.errCode||'review');
        const latest = await store.get('submissions',saved.id);
        return {...saved,status:latest?.status,reviewIncomplete:latest?.status!=='approved'};
      }
    }
    if(event.action==='reviewNews'){
      if(!scope || !await account()) return {pending:0};
      const [pending,approved]=await Promise.all([
        admin&&!studentView?store.count('submissions',{campusId:scope,status:'pending'}):0,
        store.list('submissions',{campusId:scope,owner:actorId,status:'approved'},{limit:1,approvals:true,descending:true})
      ]);
      const last=approved[0];
      return {pending,accountId:actorId,latest:last?{id:last.id,at:last.reviewedAt,title:last.title}:null};
    }
    if (event.action === 'history' || event.action === 'queue') {
      await signedIn();
      if (event.action === 'queue' && (!admin || studentView)) throw Error('仅管理员可以审核');
      const status = ['pending', 'approved', 'rejected', 'processing'].includes(event.status)
        ? event.status
        : '';
      const filter =
        event.action === 'queue'
          ? status
            ? { status }
            : event.status === 'all'
              ? {}
              : { status: 'pending' }
          : { owner: actorId, ...(status ? { status } : {}) };
      if(scope) filter.campusId=scope;
      const present = async (rows) => {
        const result = await photos(rows);
        if(event.action==='queue'){
          const owners=[...new Set(rows.map(r=>r.owner).filter(Boolean))];
          const names=new Map(await Promise.all(owners.map(async uid=>[uid,(await store.get('accounts',uid))?.name])));
          result.forEach((r,i)=>{
            const uid=rows[i].owner;
            r.submitter=names.get(uid)||'未设置昵称';
            r.submitterCode=uid?.slice(-6)||'';
          });
        }
        for(const row of result) delete row.previousPublicPhoto;
        const covers = rows
          .filter((row) => row.kind === 'menu' && row.coverFileID)
          .map((row) => row.coverFileID);
        if (covers.length) {
          const urls = await media.urls(covers);
          for (const row of result) if (row.coverFileID) row.coverPreview = urls[row.coverFileID] || '';
        }
        if (admin && event.action === 'queue')
          for (const row of result)
            if (row.kind === 'report') {
              const r = await store.get('ratings', row.reviewId);
              row.reportedComment = r?.updatedAt === row.reportedAt ? (row.replyId ? r.replies?.find(x=>x.id===row.replyId&&!x.hidden)?.comment || '回复已不可见' : r.comment) : '原评价已变更';
            }
        return result;
      };
      if (event.id && !event.after) {
        const direct = await store.get('submissions', key(event.id));
        if (direct && ((admin && event.action === 'queue') || direct.owner === actorId))
          return { items: await present([direct]), next: null };
      }
      const list = await store.list('submissions', filter, {
        limit: 25,
        cursor: key(event.after),
        descending: true,
      });
      const page = splitPage(list, 24);
      return { ...page, items: await present(page.items) };
    }
    if (event.action === 'review') return review(event);
    throw Error('功能不可用');
  };
}

module.exports = { handler, menuRows, hash };
