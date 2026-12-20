'use strict';
const { verify } = require('node:crypto');
const { handler, hash } = require('./domain');
const { ENV_ID } = require('./cloud-config');
const { salt, publicKey } = require('./identity');
const access = require('./access');
function verifyRequest(event, now = Date.now(), verifier = publicKey) {
  const { body, signature } = event;
  if (
    typeof body !== 'string' ||
    body.length > 1000000 ||
    typeof signature !== 'string' ||
    signature.length !== 88 ||
    !verify(
      null,
      Buffer.from(body),
      { key: Buffer.from(verifier, 'base64'), type: 'spki', format: 'der' },
      Buffer.from(signature, 'base64'),
    )
  )
    throw Error('管理授权无效');
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (
    p.env !== ENV_ID ||
    !Number.isSafeInteger(p.at) ||
    Math.abs(now - p.at) > 120000 ||
    !/^[a-f0-9]{32}$/.test(p.nonce) ||
    !p.cmd
  )
    throw Error('请求已过期，请校准电脑时间');
  return p;
}
const columns = {
  submissions:
    'id campusId venueId venueName floor windowName title status kind createdAt owner withdrawn fileID coverFileID remark correction destination revision rows deletedIds note activityTitle activityBody comment score reviewId reportedAt replyId processed publishedWindow',
  windows: 'id campusId venueId venueKind venueName windowName displayName floor archived photoFile',
  dishes: 'id windowId campusId venueId venueName windowName name price version archived floor photoFile',
  accounts:
    'id name approvedMerchant venueName windowName campusId desktopAdmin adminCampusId adminCampusIds adminPermissions grantVersion',
  venues: 'id campusId name displayName kind floors approved archived floorLabels',
  plans: 'id school name city status schoolId source version owner createdAt note',
  revisions: 'id campusId name action createdAt next old dishId targetId before label undone',
};
async function snapshot(store, roots, cursors = {}, actor = null) {
  const result = {},
    next = {};
  await Promise.all(
    Object.keys(columns).map(async (table) => {
      if (cursors[table] === false) return;
      if (actor && table === 'accounts') {
        result.accounts = [];
        next.accounts = false;
        return;
      }
      const list = [],
        cols = columns[table].split(' ');
      let cursor = cursors[table] || '';
      for (let i = 0; i < 6; i++) {
        const items = await store.list(table, table === 'plans' ? { type: 'campus-v1' } : {}, {
          limit: 100,
          cursor,
          descending: true,
        });
        for (const item of items) {
          if (actor && !access.scopes(actor).includes(table === 'plans' ? item.id : item.campusId))
            continue;
          if (actor && table === 'submissions' && !access.permissions(actor).includes('review')) continue;
          const row = Object.fromEntries(
            cols.filter((k) => item[k] !== undefined).map((k) => [k, item[k]]),
          );
          if (table === 'accounts') row.root = roots.has(row.id);
          if (table === 'submissions' && row.kind === 'report' && row.status === 'pending') {
            const r = await store.get('ratings', row.reviewId);
            if (r && r.updatedAt === row.reportedAt)
              row.comment = row.replyId
                ? r.replies?.find((x) => x.id === row.replyId && !x.hidden)?.comment
                : r.comment;
          }
          list.push(row);
        }
        if (items.length < 100) {
          cursor = false;
          break;
        }
        const end = items[99].id;
        if (!end || end === cursor) throw Error('数据翻页失败');
        cursor = end;
      }
      next[table] = cursor;
      result[table] = list;
    }),
  );
  return {
    result,
    next,
    scope: actor ? access.scopes(actor) : null,
    permissions: actor ? access.permissions(actor) : null,
  };
}
const allowed = new Set([
  'restoreVenue',
  'restoreCampus',
  'retireCampus',
  'removeFloor',
  'removeVenue',
  'undoDish',
  'withdraw',
  'purgeDish',
  'role',
  'deleteWindow',
  'deleteDish',
  'review',
  'submit',
  'reviewCampus',
  'submitCampus',
  'restoreDish',
  'setWindowPhoto',
  'setDishPhoto',
]);
const reviewKinds = new Set([
  'venue',
  'floor',
  'window',
  'windowEdit',
  'menu',
  'photo',
  'windowPhoto',
  'activity',
  'correction',
  'rating',
  'report',
  'windowChange',
]);
async function execute({ cmd: c, nonce }, { store, roots, media, cfg, actor = null }) {
  access.authorize(actor, c);
  const operatorId = actor?.id || Array.from(roots)[0];
  if (!operatorId || !(await store.get('accounts', operatorId))) throw Error('请核实主管理员账号');
  if (c.op === 'snapshot') return snapshot(store, roots, c.cursors, actor);
  if (c.op === 'pictures') {
    if (!Array.isArray(c.ids) || c.ids.length > 20) throw Error('请分批查看');
    const handles = await Promise.all(
      c.ids.map(async (id) => {
        if (!/^[a-z0-9]{20,65}$/.test(id)) return '';
        const t = await store.get('uploads', id);
        if (actor) {
          const s = t?.submissionId && (await store.get('submissions', t.submissionId));
          if (
            !s ||
            !access.scopes(actor).includes(s.campusId) ||
            ![s.fileID, s.coverFileID].includes('hxfmedia:' + id) ||
            (s.status !== 'approved' && !access.permissions(actor).includes('review'))
          )
            return '';
        }
        return t?.status === 'ready' && ['windowPhoto', 'photo', 'menu'].includes(t.purpose)
          ? 'hxfmedia:' + id
          : '';
      }),
    );
    return { urls: await media.urls(handles.filter(Boolean)) };
  }
  if (c.op === 'ping') return { version: 2 };
  if (c.confirmed !== true || !allowed.has(c.op)) throw Error('请确认操作');
  const rid = 'desk' + nonce;
  const audit = {
    id: rid,
    action: 'desktop.' + c.op,
    actorId: operatorId,
    createdAt: Date.now(),
    targetId: c.id || '',
    campusId: c.campusId || '',
    name: c.kind || c.confirmName || c.verdict || c.op,
  };
  async function once(tx) {
    if (await tx.get('revisions', rid)) throw Error('操作已接收，请刷新核对');
  }
  if (['retireCampus', 'restoreCampus', 'restoreVenue'].includes(c.op))
    return store.transaction(async (tx) => {
      await once(tx);
      if (c.op === 'restoreVenue') {
        const place = await tx.get('venues', c.id);
        if (
          !place?.archived ||
          place.campusId !== c.campusId ||
          c.confirmName !== (place.displayName || place.name)
        )
          throw Error('场所已变化');
        await tx.put('venues', c.id, { ...place, archived: false });
      } else {
        const item = await tx.get('plans', c.id),
          restore = c.op === 'restoreCampus';
        if (
          item?.type !== 'campus-v1' ||
          item.status !== (restore ? 'archived' : 'approved') ||
          c.confirmName !== item.name
        )
          throw Error('校区状态已变化');
        if (!restore) {
          for (const table of ['venues', 'windows', 'dishes', 'submissions']) {
            if ((await tx.list(table, { campusId: item.id }, { limit: 1 })).length)
              throw Error('校区有业务记录，不能移除');
          }
        }
        await tx.put('plans', c.id, { ...item, status: restore ? 'approved' : 'archived' });
      }
      await tx.put('revisions', rid, { ...audit, action: c.op });
      return { ok: true };
    });
  if (['removeFloor', 'removeVenue', 'undoDish', 'withdraw', 'purgeDish'].includes(c.op))
    return store.transaction(async (tx) => {
      await once(tx);
      if (!c.campusId || !c.id) throw Error('请确认目标校区');
      const read = async (name, id) => {
        const row = await tx.get(name, id);
        if (!row || row.campusId !== c.campusId) throw Error('记录已变化或不属于该校区');
        return row;
      };
      if (c.op === 'removeFloor' || c.op === 'removeVenue') {
        const original = require('./seed.json').find((x) => x.id === c.id);
        const venue = (await tx.get('venues', c.id)) || original;
        if (
          !venue ||
          venue.campusId !== c.campusId ||
          venue.archived ||
          c.confirmName !== (venue.displayName || venue.name)
        )
          throw Error('请确认场所');
        const filter = { campusId: c.campusId, venueId: c.id };
        if (c.op === 'removeFloor') {
          if (!venue.floors.includes(c.floor) || venue.floors.length < 2)
            throw Error('最后一个楼层请通过删除场所处理');
          filter.floor = c.floor;
        }
        for (const table of ['windows', 'dishes']) {
          if ((await tx.list(table, filter, { limit: 1 })).length)
            throw Error('请先处理该位置的窗口和菜品');
        }
        for (const status of ['pending', 'processing'])
          if ((await tx.list('submissions', { ...filter, status }, { limit: 1 })).length)
            throw Error('请先处理该位置的投稿');
        if (c.op === 'removeFloor') {
          const labels = { ...venue.floorLabels };
          delete labels[c.floor];
          await tx.put('venues', c.id, {
            ...venue,
            approved: true,
            floors: venue.floors.filter((f) => f !== c.floor),
            floorLabels: labels,
          });
          audit.name += ' · ' + c.floor;
        } else await tx.put('venues', c.id, { ...venue, approved: true, archived: true });
      } else if (c.op === 'undoDish') {
        const rev = await read('revisions', c.id);
        if (!rev.next || !rev.dishId || rev.undone) throw Error('这条操作不能撤回');
        const d = await read('dishes', rev.dishId);
        if (
          d.archived ||
          d.version !== rev.next.version ||
          d.name !== rev.next.name ||
          d.price !== rev.next.price ||
          d.name !== c.confirmName
        )
          throw Error('有更新的修改，无法撤回');
        const restored = rev.old
          ? {
              name: rev.old.name,
              price: rev.old.price,
              search: [rev.old.name, d.venueName, d.floor, d.windowName]
                .join(' ')
                .normalize('NFKC')
                .toLowerCase()
                .replace(/\s+/g, ''),
            }
          : { archived: true, archivedBy: operatorId, archivedAt: Date.now() };
        await tx.put('dishes', d.id, { ...d, ...restored, updatedAt: Date.now(), version: d.version + 1 });
        await tx.put('revisions', c.id, { ...rev, undone: rid });
      } else if (c.op === 'purgeDish') {
        const dish = await read('dishes', c.id);
        if (!dish.archived || dish.name !== c.confirmName || (dish.version || 0) !== c.version)
          throw Error('请先下架并核实菜品');
        await tx.remove('dishes', dish.id);
      } else {
        const s = await read('submissions', c.id);
        if (
          s.status !== 'approved' ||
          s.withdrawn ||
          !['activity', 'photo', 'windowPhoto', 'windowEdit'].includes(s.kind)
        )
          throw Error('无法撤回此投稿');
        const table = s.kind === 'photo' ? 'dishes' : 'windows';
        const target = await read(
          table,
          s.kind === 'photo' ? s.dishId : hash([s.venueId, s.floor, s.windowName].join('\n')),
        );
        if (s.kind === 'activity') {
          if (target.activity?.id !== s.id) throw Error('活动已更新');
          delete target.activity;
        } else {
          if (!s.fileID || target.photoFile !== s.fileID) throw Error('主图已更新');
          target.photoFile = s.previousPublicPhoto || '';
        }
        await tx.put(table, target.id, target);
        await tx.put('submissions', s.id, {
          ...s,
          withdrawn: true,
          status: 'rejected',
          note: '管理员已撤回',
        });
      }
      await tx.put('revisions', rid, { ...audit, action: c.op });
      return { ok: true };
    });
  if (c.op === 'role')
    return store.transaction(async (tx) => {
      await once(tx);
      if (roots.has(c.id) || typeof c.enabled !== 'boolean') throw Error('不能变更主管理员');
      const a = await tx.get('accounts', c.id);
      const changes = await access.grant(tx, a, c);
      await tx.put('revisions', rid, {
        ...audit,
        ...changes,
        action: c.enabled ? 'grantAdmin' : 'revokeAdmin',
      });
      return { ok: true };
    });
  if (c.op === 'deleteDish' || c.op === 'restoreDish')
    return store.transaction(async (tx) => {
      await once(tx);
      const dish = await tx.get('dishes', c.id);
      if (
        !dish ||
        !c.campusId ||
        dish.campusId !== c.campusId ||
        dish.name !== c.confirmName ||
        dish.windowId !== c.windowId ||
        (dish.version || 0) !== c.version ||
        !!dish.archived !== (c.op === 'restoreDish')
      )
        throw Error('菜品已变化，请刷新');
      const w = await tx.get('windows', dish.windowId);
      if (!w || w.archived || w.campusId !== c.campusId) throw Error('请核对窗口状态');
      if (
        (
          await tx.list(
            'submissions',
            {
              campusId: w.campusId,
              venueId: w.venueId,
              floor: w.floor,
              windowName: w.windowName,
              status: 'processing',
            },
            { limit: 1 },
          )
        ).length
      )
        throw Error('请先完成菜单入库');
      await tx.put('dishes', dish.id, {
        ...dish,
        archived: !dish.archived,
        archivedAt: dish.archived ? 0 : Date.now(),
        archivedBy: dish.archived ? '' : operatorId,
        version: (dish.version || 0) + 1,
      });
      await tx.put('revisions', rid, {
        ...audit,
        dishId: dish.id,
        action: dish.archived ? 'restoreDish' : 'archiveDish',
      });
      return { ok: true };
    });
  const photoTargets = {
    setWindowPhoto: { table: 'windows', field: 'windowId', purpose: 'windowPhoto', missing: '窗口不存在或已下架' },
    setDishPhoto: { table: 'dishes', field: 'dishId', purpose: 'photo', missing: '菜品不存在或已下架' },
  };
  if (photoTargets[c.op]) {
    const spec = photoTargets[c.op];
    const targetId = c[spec.field];
    if (
      typeof c.campusId !== 'string' ||
      !c.campusId ||
      typeof targetId !== 'string' ||
      !targetId ||
      typeof c.image !== 'string' ||
      !c.image
    )
      throw Error('请核对目标和图片参数');
    const current = await store.get(spec.table, targetId);
    if (!current || current.archived || current.campusId !== c.campusId) throw Error(spec.missing);
    const parts = c.parts == null ? 1 : c.parts;
    const part = c.part == null ? 0 : c.part;
    if (!Number.isInteger(parts) || parts < 1 || parts > 12 || !Number.isInteger(part) || part < 0 || part >= parts)
      throw Error('图片分片参数无效');
    let fullImage = c.image;
    const tempPartKeys = [];
    if (parts > 1) {
      if (typeof c.uploadId !== 'string' || !/^[a-z0-9_-]{8,64}$/i.test(c.uploadId))
        throw Error('图片上传编号无效');
      if (c.image.length > 70000) throw Error('图片分片过大');
      const partKey = (i) => hash('posterPart\n' + c.uploadId + '\n' + targetId + '\n' + i);
      if (part < parts - 1) {
        await store.put('uploads', partKey(part), {
          id: partKey(part),
          owner: operatorId,
          purpose: 'posterPart',
          part,
          data: c.image,
          createdAt: Date.now(),
        });
        return { ok: true, part, received: true };
      }
      const prevChunks = [];
      for (let i = 0; i < parts - 1; i++) {
        const k = partKey(i);
        const rec = await store.get('uploads', k);
        if (!rec || rec.purpose !== 'posterPart' || typeof rec.data !== 'string')
          throw Error('图片分片缺失，请重试');
        prevChunks.push(rec.data);
        tempPartKeys.push(k);
      }
      fullImage = [...prevChunks, c.image].join('');
    }
    const img = media.decode(fullImage);
    if (img.content.length > 500000) throw Error('图片文件过大');
    const key = hash(spec.purpose + '\n' + nonce + '\n' + targetId);
    const cloudFileID = await media.upload(key, img);
    let prev = '';
    await store.transaction(async (tx) => {
      await once(tx);
      const row = await tx.get(spec.table, targetId);
      if (!row || row.archived || row.campusId !== c.campusId) throw Error('记录状态已变化，请刷新');
      prev = row.photoFile || '';
      await tx.put('uploads', key, {
        id: key,
        owner: operatorId,
        purpose: spec.purpose,
        status: 'ready',
        cloudFileID,
        createdAt: Date.now(),
      });
      await tx.put(spec.table, row.id, { ...row, photoFile: 'hxfmedia:' + key });
      await tx.put('revisions', rid, {
        ...audit,
        targetId: row.id,
        action: c.op,
        before: prev,
        next: 'hxfmedia:' + key,
      });
    });
    for (const k of tempPartKeys) {
      await store.remove('uploads', k).catch(() => {});
    }
    if (c.cleanupPrevious !== false && prev && prev !== 'hxfmedia:' + key) {
      try {
        await media.remove(prev);
        const oldKey = media.path(prev);
        if (oldKey) await store.remove('uploads', oldKey).catch(() => {});
      } catch {}
    }
    return { ok: true, [spec.field]: targetId, photoFile: 'hxfmedia:' + key };
  }
  const e = { action: c.op, id: c.id, verdict: c.verdict, note: c.note, version: c.version };
  if (!['submitCampus', 'reviewCampus'].includes(c.op)) {
    if (!c.campusId || typeof c.campusId !== 'string') throw Error('请选择校区');
    e.scopeCampus = c.campusId;
  }
  if (c.op === 'deleteWindow')
    Object.assign(e, { action: 'adminCatalog', op: 'deleteWindow', confirmName: c.confirmName });
  if (c.op === 'submitCampus')
    Object.assign(e, { school: c.school, name: c.name, city: c.city, source: c.source });
  if (c.op === 'submit') {
    if (!['venue', 'floor', 'window', 'menu', 'correction', 'activity'].includes(c.kind))
      throw Error('不支持此类发布');
    Object.assign(e, {
      kind: c.kind,
      campusId: c.campusId,
      venueId: c.venueId,
      venueName: c.venueName,
      venueKind: c.venueKind,
      floor: c.floor,
      windowName: c.windowName,
      field: c.field,
      label: c.label,
      activityTitle: c.activityTitle,
      activityBody: c.activityBody,
      requestKey: nonce,
    });
    if (c.kind === 'menu' || c.field === 'window' || c.kind === 'activity') {
      const w = await store.get('windows', c.windowId);
      if (!w || w.archived || w.campusId !== c.campusId || w.id !== c.windowId)
        throw Error('请选择有效窗口');
      Object.assign(e, {
        venueId: w.venueId,
        floor: w.floor,
        windowName: w.windowName,
        expectedWindow: w.id,
      });
    }
    if (c.kind === 'menu') {
      e.rows = c.rows;
      if (!Array.isArray(c.rows) || !c.rows.length || c.rows.length > 300) throw Error('请核对菜单行数');
      const norm = (name) => String(name).normalize('NFKC').toLowerCase().replace(/\s/g, '');
      let cursor;
      const byName = new Map(),
        byId = new Map();
      do {
        const part = await store.list('dishes', { windowId: c.windowId }, { limit: 100, cursor });
        for (const d of part) {
          byName.set(norm(d.name), d);
          byId.set(d.id, d);
        }
        cursor = part.length === 100 ? part[99].id : null;
      } while (cursor);
      for (const r of c.rows) {
        const same = byName.get(norm(r.name)) || byId.get(hash(c.windowId + '\n' + norm(r.name)));
        if (same && same.id !== r.dishId) throw Error('已有同名菜品，请先核对：' + r.name);
        if (r.dishId) {
          const prev = byId.get(r.dishId);
          if (!prev || prev.archived || (prev.version || 0) !== r.version)
            throw Error('菜品已变更，请刷新核对');
        }
      }
    }
  }
  let rejectFiles = [];
  if (c.op === 'review') {
    const s = await store.get('submissions', c.id);
    if (
      !s ||
      s.campusId !== c.campusId ||
      !reviewKinds.has(s.kind) ||
      s.status !== c.status ||
      (s.revision || 0) !== c.revision
    )
      throw Error('投稿已变化或类型不支持，请刷新核实');
    e.revision = s.revision;
    if (s.status === 'processing') {
      if (s.kind !== 'menu' || c.verdict !== 'approved') throw Error('仅可继续入库');
      e.resume = true;
    } else if (s.status !== 'pending') throw Error('投稿已处理');
    else if (s.kind === 'menu' && c.verdict === 'approved' && c.rows) e.edits = { rows: c.rows };
    if ((s.fileID || s.coverFileID) && c.verdict === 'approved' && !c.viewed)
      throw Error('请先核对投稿照片');
    if (c.verdict === 'rejected' && c.cleanupPhoto === true && s.kind !== 'merchant')
      rejectFiles = [...new Set([s.fileID, s.coverFileID].filter(Boolean))];
  }
  const rows = e.rows || e.edits?.rows;
  if (
    rows &&
    (!Array.isArray(rows) ||
      rows.some(
        (x) =>
          !x ||
          typeof x.name !== 'string' ||
          !x.name.trim() ||
          x.name.length > 40 ||
          typeof x.price !== 'string' ||
          !/^\d{1,5}(\.\d{1,2})?$/.test(x.price),
      ))
  )
    throw Error('请核对菜名和单价');
  // The operator signs the reviewed content. WeChat submissions still use the original safety checks.
  const moderation = async (content) => {
    if (
      typeof content !== 'string' ||
      !content.trim() ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(content)
    )
      throw Error('请检查发布文字');
  };
  const run = handler({ store, operatorId, media, moderation, activitiesEnabled: cfg.activitiesEnabled });
  await store.transaction(async (tx) => {
    await once(tx);
    await tx.put('revisions', rid, { ...audit, name: '已确认 · ' + audit.name });
  });
  let result = await run(e);
  if (rejectFiles.length) {
    for (const h of rejectFiles) {
      try {
        await media.remove(h);
        const k = media.path(h);
        if (k) await store.remove('uploads', k).catch(() => {});
      } catch {}
    }
  }
  if (c.op === 'submitCampus') {
    await run({ action: 'reviewCampus', id: result.id, version: result.version, verdict: 'approved' });
    return { id: result.id, status: 'approved' };
  }
  if (result.more || result.status === 'processing') {
    const id = result.id || e.id;
    return { id, status: 'processing', processed: result.processed || 8 };
  }
  return result;
}
async function dispatch(event, services) {
  let principal = null,
    verifier = publicKey;
  try {
    if (event?.action !== 'desktop') throw Error();
    if (event.delegate) {
      if (!/^[a-f0-9]{28}$/.test(event.delegate)) throw Error();
      principal = await services.store.get('accounts', event.delegate);
      if (!principal?.desktopAdmin || !principal.deskKey || principal.id !== event.delegate) throw Error();
      verifier = principal.deskKey;
    }
    const payload = verifyRequest(event, Date.now(), verifier);
    if ((payload.delegate || '') !== (principal?.id || '')) throw Error();
    return execute(payload, { ...services, actor: principal });
  } catch {
    throw Error('管理授权无效');
  }
}
async function gateway(event, services) {
  const respond = (statusCode, value) => ({
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    isBase64Encoded: false,
    body: JSON.stringify(value),
  });
  if (event.httpMethod !== 'POST' || !event.body || event.body.length > 1200000)
    return respond(403, { error: '管理授权无效' });
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body;
    return respond(200, await dispatch(typeof raw === 'string' ? JSON.parse(raw) : raw, services));
  } catch (err) {
    if (err.message === '管理授权无效' || err instanceof SyntaxError)
      return respond(403, { error: '管理授权无效' });
    return respond(400, {
      error:
        !err.code && !err.errCode && /^[\u4e00-\u9fa5]/.test(err.message)
          ? err.message
          : '操作未完成，请刷新核实',
    });
  }
}
module.exports = { salt, publicKey, verifyRequest, execute, dispatch, gateway };

module.exports.isCampusAdmin = access.isCampusAdmin;
