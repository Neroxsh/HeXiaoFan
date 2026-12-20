'use strict';
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  { randomBytes, createHash } = require('node:crypto');
const { env: ENV_ID, salt } = require('../../cloudfunctions/campus/identity');
const endpoint =
  'https://example-env-1234567890.ap-shanghai.app.tcloudbase.com/operations/v1';
const { catalog } = require('../../cloudfunctions/campus/registry');
const token = randomBytes(24).toString('hex');
const { login, sign, keyOf, publicOf } = require('./auth.cjs');
const seed = require('../../cloudfunctions/campus/seed.json');
const ops = require('./operations.cjs');
const { renderPoster, buildPosterFromRows, extractRowsFromPoster, compressImageFile } = require('./poster.cjs');
const authState = new Map();
setInterval(() => {
  for (const [sid, s] of authState)
    if (!bridge.isPersistent(s) && Date.now() > s.until) authState.delete(sid);
}, 60000).unref();
let failed = 0,
  lock = 0,
  authBusy = false,
  writing = false;
class Notice extends Error {}
function transient(error) {
  return ['UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(
    error.cause?.code,
  );
}
async function photoBytes(url) {
  const signal = AbortSignal.timeout(32000);
  for (let attempt = 0; ; attempt++) {
    try {
      const reply = await fetch(url, { redirect: 'error', signal });
      if (!reply.ok) throw Error('照片不可用');
      return Buffer.from(await reply.arrayBuffer());
    } catch (error) {
      if (signal.aborted || attempt >= 2 || !transient(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
}
async function call(key, cmd) {
  const readOnly = ['ping', 'snapshot', 'pictures'].includes(cmd.op);
  const signal = AbortSignal.timeout(125000);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sign(key, ENV_ID, cmd)),
        signal,
      });
      if (response.status === 403)
        throw new Notice(
          cmd.op === 'ping' ? '登录未通过，请核对账号、密码和电脑时间' : '授权已失效，请重新登录',
        );
      if (response.status === 429) throw new Notice('请求过于频繁，请稍后再试');
      const value = await response.json();
      if (!response.ok || value.error)
        throw new Notice(value.error || value.message || '管理接口未响应，请检查网络');
      return value;
    } catch (error) {
      if (error instanceof Notice) throw error;
      if (!readOnly) throw new Notice('连接中断，操作结果待确认。请先刷新核实，避免重复提交');
      if (signal.aborted || attempt >= 2 || !transient(error)) {
        throw new Notice('未能连接管理服务，请检查网络后重试');
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
}
let photos = new Map(),
  accounts = new Map(),
  loaded,
  loading;
async function refresh(key) {
  const data = {},
    cursors = {};
  for (let i = 0; i < 30; i++) {
    const { result, next, scope, permissions } = await call(key, { op: 'snapshot', cursors });
    if (!result || !next) throw new Notice('云端数据格式异常');
    if (i && JSON.stringify(scope) !== JSON.stringify(data.scope))
      throw new Notice('授权已变化，重新登录后生效');
    data.scope = scope;
    data.permissions = permissions;
    for (const [name, items] of Object.entries(result)) (data[name] ??= []).push(...items);
    Object.assign(cursors, next);
    if (!Object.values(cursors).some(Boolean)) break;
    if (i === 29) throw new Notice('记录过多，请分批查询');
  }
  data.venues = Array.from(
    new Map(
      [
        ...seed.filter((v) => !data.scope || data.scope.includes(v.campusId)),
        ...data.venues.filter((v) => v.approved),
      ].map((v) => [v.id, v]),
    ).values(),
  );
  data.plans = catalog(data.plans, data.scope);
  const names = new Map(data.accounts.map((a) => [a.id, a.name]));
  const links = new Map(),
    users = new Map();
  for (const k of ['windows', 'dishes', 'submissions', 'plans'])
    for (const row of data[k]) {
      for (const [ref, handle] of [
        ['photo', row.photoFile || row.fileID || row.coverFileID],
        ['cover', row.fileID && row.coverFileID !== row.fileID && row.coverFileID],
      ]) {
        if (
          (k !== 'submissions' ||
            ['window', 'windowPhoto', 'windowEdit', 'menu', 'photo'].includes(row.kind)) &&
          /^hxfmedia:[a-z0-9]{20,65}$/.test(handle || '')
        ) {
          row[ref] = createHash('sha256')
            .update(token + handle)
            .digest('hex')
            .slice(0, 32);
          links.set(row[ref], handle.slice(9));
        }
      }
      if (
        k === 'submissions' &&
        row.photo &&
        ['window', 'menu'].includes(row.kind) &&
        !row.deletedIds?.length &&
        !row.rows?.length
      )
        row.job = createHash('sha256')
          .update([row.id, row.revision, row.fileID || row.coverFileID].join('/'))
          .digest('hex')
          .slice(0, 32);
      if (row.owner) row.author = (names.get(row.owner) || '未设置昵称') + ' · ' + row.owner.slice(-6);
      for (const key of ['owner', 'photoFile', 'fileID', 'coverFileID']) delete row[key];
    }
  for (const a of data.accounts) {
    a.role = a.root || a.desktopAdmin ? '管理员' : a.approvedMerchant ? '认证商家' : '普通用户';
    a.ref = createHash('sha256')
      .update(token + a.id)
      .digest('hex')
      .slice(0, 32);
    users.set(a.ref, a.id);
    a.id = a.id.slice(-6);
  }
  data.submissions.sort((a, b) => b.createdAt - a.createdAt);
  data.revisions.sort((a, b) => b.createdAt - a.createdAt);
  data.revisions = data.revisions
    .filter((r) => r.action !== 'homeCurrent')
    .map((r) => ({
      ...r,
      action: r.action || (r.next ? (r.old ? '编辑菜品' : '新增菜品') : '资料变更'),
      name: r.name || r.next?.name || r.label || r.old?.name || r.before || r.targetId || '校园资料',
    }));
  photos = links;
  accounts = users;
  loaded = data;
  return data;
}
async function save(session, c) {
  if (
    !loaded ||
    !c ||
    c.confirmed !== true ||
    ![
      'role',
      'restoreVenue',
      'retireCampus',
      'restoreCampus',
      'removeFloor',
      'removeVenue',
      'undoDish',
      'withdraw',
      'purgeDish',
      'deleteWindow',
      'deleteDish',
      'restoreDish',
      'review',
      'submit',
      'reviewCampus',
      'submitCampus',
      'setWindowPhoto',
      'setDishPhoto',
    ].includes(c.op)
  )
    throw new Notice('请先刷新并确认操作');
  if (c.op === 'role') {
    const id = accounts.get(c.id);
    if (!id) throw new Notice('请重新选择账号');
    c.id = id;
  }
  if (c.op === 'review') {
    const r = loaded.submissions.find((x) => x.id === c.id);
    if (!r) throw new Notice('请刷新投稿');
    c.viewed = !!r.photo && session.viewed.has(r.photo) && (!r.cover || session.viewed.has(r.cover));
  }
  let credentials;
  if (c.op === 'role') {
    delete c.loginKey;
    if (c.enabled && c.issueLogin) {
      const password = randomBytes(18).toString('base64url');
      c.loginKey = publicOf(await keyOf(c.id, password, salt));
      credentials = { user: c.id, password };
    }
  }
  let v = await call(session.key, c);
  const id = v.id || c.id;
  if (v.status === 'processing') {
    for (let i = 0; i < 38 && v.status === 'processing'; i++) {
      try {
        v = await call(session.key, {
          op: 'review',
          confirmed: true,
          id,
          campusId: c.campusId,
          revision: c.revision || 1,
          status: 'processing',
          verdict: 'approved',
          viewed: true,
        });
      } catch {
        return { id, status: 'processing' };
      }
    }
  }
  return { ...v, id, credentials };
}
function cleanPublishRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 300) throw new Notice('请填写 1–300 道菜');
  const seen = new Set();
  return rows.map((r) => {
    const name = typeof r?.name === 'string' ? r.name.trim() : '';
    const price = r?.price == null ? '' : String(r.price).trim();
    const key = name.normalize('NFKC').replace(/\s/g, '').toLowerCase();
    if (!key || name.length > 40 || /[\x00-\x1f]/.test(name))
      throw new Notice('菜名格式不正确：' + (name || '空'));
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(price))
      throw new Notice('存在未定价或格式不正确的菜品：' + (name || '未知'));
    if (seen.has(key)) throw new Notice('重复菜名，请合并：' + name);
    seen.add(key);
    return { name, price };
  });
}
function buildMenuDiff(existingDishes, rows) {
  const norm = (x) => x.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  const updates = [];
  let added = 0,
    updated = 0,
    unchanged = 0;
  for (const r of rows) {
    const key = norm(r.name);
    const old = existingDishes.find((d) => norm(d.name) === key);
    if (old?.archived) throw new Notice(r.name + ' 已下架，请先恢复');
    if (old && old.price === Math.round(Number(r.price) * 100) && old.name === r.name) {
      unchanged++;
      continue;
    }
    if (old) {
      updates.push({ name: r.name, price: r.price, dishId: old.id, version: old.version || 0 });
      updated++;
    } else {
      updates.push({ name: r.name, price: r.price });
      added++;
    }
  }
  return { updates, added, updated, unchanged };
}
async function ensureViewed(session, row) {
  for (const ref of [row.photo, row.cover].filter(Boolean)) {
    if (!session.viewed.has(ref)) {
      await download(ref, session);
      session.viewed.add(ref);
    }
  }
}
async function uploadEntityPhoto(session, op, idField, campusId, targetId, base64) {
  const chunkSize = 48000;
  const chunks = [];
  for (let i = 0; i < base64.length; i += chunkSize) chunks.push(base64.slice(i, i + chunkSize));
  if (chunks.length === 1) {
    return save(session, {
      op,
      confirmed: true,
      campusId,
      [idField]: targetId,
      image: chunks[0],
      cleanupPrevious: true,
    });
  }
  const uploadId = randomBytes(12).toString('hex');
  let out;
  for (let i = 0; i < chunks.length; i++) {
    out = await save(session, {
      op,
      confirmed: true,
      campusId,
      [idField]: targetId,
      uploadId,
      part: i,
      parts: chunks.length,
      image: chunks[i],
      cleanupPrevious: true,
    });
  }
  return out;
}
function uploadWindowPoster(session, campusId, windowId, base64) {
  return uploadEntityPhoto(session, 'setWindowPhoto', 'windowId', campusId, windowId, base64);
}
async function applyWindowPoster(session, w, rawRows, posterSpec) {
  if (!posterSpec) return null;
  const spec =
    posterSpec === true
      ? buildPosterFromRows({
          school: loaded?.plans?.find((p) => p.id === w.campusId)?.school || '河南大学',
          venueName: w.venueName,
          floor: w.floor,
          windowName: w.windowName,
          dishes: rawRows,
        })
      : posterSpec;
  const rendered = await renderPoster(spec);
  await uploadWindowPoster(session, w.campusId, w.id, rendered.base64);
  return rendered.bytes;
}
async function queueSubmissionTask(session, row) {
  const bytes = await download(row.photo, session);
  session.viewed.add(row.photo);
  if (row.cover && !session.viewed.has(row.cover)) {
    await download(row.cover, session);
    session.viewed.add(row.cover);
  }
  const title = [row.venueName, row.floor, row.windowName].filter(Boolean).join(' · ');
  jobs.queue(row.job, title, bytes);
  return title;
}
async function publishWindowAndMenu(session, row, rawRows, taskId, posterSpec) {
  const effectiveRows =
    (!Array.isArray(rawRows) || !rawRows.length) && posterSpec && typeof posterSpec === 'object'
      ? extractRowsFromPoster(posterSpec)
      : rawRows;
  const rows = cleanPublishRows(effectiveRows);
  let posterBytes = null;
  let preRendered = null;
  if (posterSpec && typeof posterSpec === 'object') preRendered = await renderPoster(posterSpec);
  await ensureViewed(session, row);
  if (row.kind === 'menu' && row.status === 'pending') {
    const res = await save(session, {
      op: 'review',
      confirmed: true,
      campusId: row.campusId,
      id: row.id,
      revision: row.revision || 0,
      status: 'pending',
      verdict: 'approved',
      rows,
    });
    if (res.status === 'processing') return { ...res, submissionId: row.id, kind: 'menu' };
    await refresh(session.key);
    const w =
      loaded.windows.find((x) => x.id === row.publishedWindow && x.campusId === row.campusId && !x.archived) ||
      loaded.windows.find(
        (x) =>
          x.campusId === row.campusId &&
          x.venueId === row.venueId &&
          x.floor === row.floor &&
          x.windowName === row.windowName &&
          !x.archived,
      );
    if (w && (preRendered || posterSpec)) {
      if (preRendered) {
        await uploadWindowPoster(session, w.campusId, w.id, preRendered.base64);
        posterBytes = preRendered.bytes;
      } else posterBytes = await applyWindowPoster(session, w, rows, posterSpec);
      await refresh(session.key);
    }
    if (taskId)
      try {
        jobs.cancel(taskId);
      } catch {}
    return { status: 'approved', submissionId: row.id, kind: 'menu', count: rows.length, posterBytes };
  }
  if (row.kind === 'window' && ['pending', 'approved'].includes(row.status)) {
    const submissionId = row.id;
    const wasPending = row.status === 'pending';
    if (wasPending) {
      await save(session, {
        op: 'review',
        confirmed: true,
        campusId: row.campusId,
        id: submissionId,
        revision: row.revision || 0,
        status: 'pending',
        verdict: 'approved',
      });
      await refresh(session.key);
      row = loaded.submissions.find((x) => x.id === submissionId);
      if (!row) throw new Notice('窗口已审核，但刷新后未定位到记录，请手动核实');
    }
    const w = loaded.windows.find(
      (x) => x.id === row.publishedWindow && x.campusId === row.campusId && !x.archived,
    );
    if (!w) throw new Notice('未匹配到已发布的窗口，请刷新核实');
    if (preRendered) {
      await uploadWindowPoster(session, w.campusId, w.id, preRendered.base64);
      posterBytes = preRendered.bytes;
    } else if (posterSpec) {
      posterBytes = await applyWindowPoster(session, w, rows, posterSpec);
    }
    const { updates, added, updated, unchanged } = buildMenuDiff(
      loaded.dishes.filter((d) => d.windowId === w.id),
      rows,
    );
    if (updates.length) {
      const menuRes = await save(session, {
        op: 'submit',
        confirmed: true,
        kind: 'menu',
        campusId: w.campusId,
        windowId: w.id,
        rows: updates,
      });
      if (menuRes.status === 'processing') {
        await refresh(session.key);
        return {
          ...menuRes,
          submissionId,
          windowId: w.id,
          windowApproved: wasPending,
          added,
          updated,
          unchanged,
          posterBytes,
        };
      }
    }
    await refresh(session.key);
    if (taskId)
      try {
        jobs.cancel(taskId);
      } catch {}
    return {
      status: 'approved',
      submissionId,
      windowId: w.id,
      windowApproved: wasPending,
      added,
      updated,
      unchanged,
      total: rows.length,
      posterBytes,
    };
  }
  throw new Notice('仅支持待审或刚通过的窗口/菜单投稿直接上架');
}
async function readBody(req, max = 450000) {
  const chunks = [];
  let size = 0;
  for await (const b of req) {
    size += b.length;
    if (size > max) throw new Notice('文件过大');
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}
const jobs = require('./agent.cjs');
jobs.prune();
const waiting = new Map(),
  cache = new Map();
let timer;
function download(key, session) {
  if (!photos.has(key)) return Promise.reject(Error('请刷新照片'));
  if (cache.has(key)) return cache.get(key);
  const pending = new Promise((ok, fail) => {
    waiting.set(key, { id: photos.get(key), ok, fail });
    timer ??= setTimeout(() => collect(session), 110);
  });
  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
async function collect(session) {
  const group = [...waiting.entries()].slice(0, 20);
  for (const [key] of group) waiting.delete(key);
  try {
    const { urls } = await call(session.key, { op: 'pictures', ids: group.map(([, v]) => v.id) });
    const queue = [...group];
    async function worker() {
      while (queue.length) {
        const [key, row] = queue.shift();
        try {
          const url = new URL(urls['hxfmedia:' + row.id]);
          if (
            url.protocol !== 'https:' ||
            !/\.(myqcloud\.com|tcb\.qcloud\.la|tcloudbaseapp\.com|storage\.tcloudbase\.com)$/.test(
              url.hostname,
            )
          )
            throw Error('存储域名不可用');
          const bytes = await photoBytes(url);
          if (
            bytes.length > 10485760 ||
            !((bytes[0] === 255 && bytes[1] === 216) || (bytes[0] === 137 && bytes[1] === 80))
          )
            throw Error('照片格式不支持');
          row.ok(bytes);
        } catch (e) {
          row.fail(e);
        }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
  } catch (e) {
    for (const [, v] of group) v.fail(e);
  } finally {
    while (cache.size > 64) cache.delete(cache.keys().next().value);
    timer = waiting.size ? setTimeout(() => collect(session), 40) : null;
  }
}
function currentJobs() {
  const valid = new Set(
    (loaded?.submissions || [])
      .filter((s) => s.status === 'pending' || (s.status === 'approved' && s.kind === 'window'))
      .map((s) => s.job),
  );
  return jobs.list().filter((t) => valid.has(t.id));
}
const bridge = require('./bridge.cjs').create();
process.on('exit', bridge.stop);
const server = http.createServer(async (req, res) => {
  const base = '127.0.0.1:' + server.address().port;
  const reply = (data, type = 'application/json', status = 200) => {
    res.writeHead(status, {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Type': type,
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  if (req.url === '/tools' && req.headers.host === base && req.method === 'POST' && !req.headers.origin) {
    try {
      const payload = JSON.parse(await readBody(req, 800000));
      const inScope = (campusId, auth) => auth.campusId === 'all' || campusId === auth.campusId;
      if (payload.name === 'campus_sync') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'publish');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        loading ??= refresh(auth.session.key).finally(() => (loading = null));
        await loading;
        const proj = ops.project(loaded, auth.campusId);
        bridge.record('campus_sync');
        return reply({
          ok: true,
          campus: proj.campus,
          pending: proj.submissions.filter((s) => s.status === 'pending').length,
          windows: proj.windows.filter((w) => !w.archived).length,
          dishes: proj.dishes.filter((d) => !d.archived).length,
          syncedAt: Date.now(),
        });
      }
      if (payload.name === 'menu_next') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'publish');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        loading ??= refresh(auth.session.key).finally(() => (loading = null));
        await loading;
        const eligible = (loaded?.submissions || []).filter(
          (s) => inScope(s.campusId, auth) && s.job && s.status === 'pending',
        );
        const readyIds = new Set(currentJobs().filter((j) => j.state === 'ready').map((j) => j.id));
        const fallback = !eligible.length
          ? (loaded?.submissions || []).find(
              (s) =>
                inScope(s.campusId, auth) &&
                s.job &&
                s.status === 'approved' &&
                s.kind === 'window' &&
                readyIds.has(s.job),
            )
          : null;
        const row = eligible[0] || fallback;
        if (!row) {
          bridge.record('menu_next');
          return reply({ done: true, pending: 0 });
        }
        const title = await queueSubmissionTask(auth.session, row);
        bridge.record('menu_next');
        return reply({
          done: false,
          id: row.job,
          submissionId: row.id,
          campusId: row.campusId,
          venueName: row.venueName,
          floor: row.floor,
          windowName: row.windowName,
          kind: row.kind,
          status: row.status,
          title,
          remaining: Math.max(0, eligible.length - 1),
        });
      }
      if (payload.name === 'menu_queue') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'publish');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const subId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
        if (!subId) throw new Notice('请提供投稿 ID');
        let row = loaded?.submissions?.find((s) => s.id === subId && inScope(s.campusId, auth));
        if (!row) {
          loading ??= refresh(auth.session.key).finally(() => (loading = null));
          await loading;
          row = loaded?.submissions?.find((s) => s.id === subId && inScope(s.campusId, auth));
        }
        if (!row || !row.job || !(row.status === 'pending' || (row.status === 'approved' && row.kind === 'window')))
          throw new Notice('该投稿不支持拉取照片或已处理');
        const title = await queueSubmissionTask(auth.session, row);
        bridge.record('menu_queue');
        return reply({
          id: row.job,
          submissionId: row.id,
          title,
          kind: row.kind,
          status: row.status,
          state: 'ready',
        });
      }
      if (payload.name === 'menu_reject') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'publish');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const subId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
        const note = typeof payload.args?.note === 'string' ? payload.args.note.trim() : '';
        if (!subId || !note) throw new Notice('请提供投稿 ID 与退回原因');
        writing = true;
        try {
          let row = loaded?.submissions?.find((s) => s.id === subId && inScope(s.campusId, auth));
          if (!row) {
            await refresh(auth.session.key);
            row = loaded?.submissions?.find((s) => s.id === subId && inScope(s.campusId, auth));
          }
          if (!row || row.status !== 'pending' || row.kind === 'merchant')
            throw new Notice('该投稿不支持打回或已处理');
          const cleanupPhoto = payload.args?.cleanupPhoto !== false;
          await save(auth.session, {
            op: 'review',
            confirmed: true,
            campusId: row.campusId,
            id: row.id,
            revision: row.revision || 0,
            status: 'pending',
            verdict: 'rejected',
            note,
            cleanupPhoto,
          });
          if (row.job)
            try {
              jobs.cancel(row.job);
            } catch {}
          await refresh(auth.session.key);
          bridge.record('menu_reject');
          return reply({ status: 'rejected', submissionId: row.id, cleanedPhoto: cleanupPhoto });
        } finally {
          writing = false;
        }
      }
      if (payload.name === 'menu_publish') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'publish');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const taskId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
        jobs.image(taskId);
        writing = true;
        try {
          let row = loaded?.submissions?.find((s) => s.job === taskId && inScope(s.campusId, auth));
          if (!row) {
            await refresh(auth.session.key);
            row = loaded?.submissions?.find((s) => s.job === taskId && inScope(s.campusId, auth));
          }
          if (!row) throw new Notice('未在已授权校区找到对应投稿，请先刷新管理台');
          const posterSpec = payload.args?.poster || (payload.args?.autoPoster ? true : null);
          const out = await publishWindowAndMenu(
            auth.session,
            row,
            payload.args?.rows,
            taskId,
            posterSpec,
          );
          bridge.record('menu_publish');
          return reply(out);
        } finally {
          writing = false;
        }
      }
      if (payload.name === 'window_set_poster') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'publish');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const winId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
        if (!winId) throw new Notice('请提供窗口 ID');
        writing = true;
        try {
          let w = loaded?.windows?.find((x) => x.id === winId && !x.archived && inScope(x.campusId, auth));
          if (!w) {
            await refresh(auth.session.key);
            w = loaded?.windows?.find((x) => x.id === winId && !x.archived && inScope(x.campusId, auth));
          }
          if (!w) throw new Notice('未在已授权校区找到营业窗口');
          const dishes = loaded.dishes
            .filter((d) => d.windowId === w.id && !d.archived)
            .map((d) => ({ name: d.name, price: d.price == null ? '' : d.price / 100 }));
          const bytes = await applyWindowPoster(auth.session, w, dishes, payload.args?.poster || true);
          await refresh(auth.session.key);
          bridge.record('window_set_poster');
          return reply({ ok: true, windowId: w.id, bytes });
        } finally {
          writing = false;
        }
      }
      if (payload.name === 'dish_set_photo') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'agent');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const dishId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
        const imagePath = typeof payload.args?.imagePath === 'string' ? payload.args.imagePath.trim() : '';
        if (!dishId || !imagePath) throw new Notice('请提供菜品 ID 和本地图片路径');
        writing = true;
        try {
          let d = loaded?.dishes?.find((x) => x.id === dishId && !x.archived && inScope(x.campusId, auth));
          if (!d) {
            await refresh(auth.session.key);
            d = loaded?.dishes?.find((x) => x.id === dishId && !x.archived && inScope(x.campusId, auth));
          }
          if (!d) throw new Notice('未在已授权校区找到在售菜品');
          const img = await compressImageFile(imagePath);
          const out = await uploadEntityPhoto(auth.session, 'setDishPhoto', 'dishId', d.campusId, d.id, img.base64);
          await refresh(auth.session.key);
          bridge.record('dish_set_photo');
          return reply({ ok: true, dishId: d.id, name: d.name, bytes: img.bytes, photoFile: out.photoFile });
        } finally {
          writing = false;
        }
      }
      if (payload.name === 'submission_review') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'agent');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const targetId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
        const verdict = payload.args?.verdict;
        const note = typeof payload.args?.note === 'string' ? payload.args.note.trim() : '';
        if (!targetId || !['approved', 'rejected'].includes(verdict))
          throw new Notice('请提供有效投稿 ID 与审核结论');
        if (verdict === 'rejected' && !note) throw new Notice('退回时请填写退回原因');
        writing = true;
        try {
          if (!loaded) await refresh(auth.session.key);
          let row = loaded.submissions?.find((s) => s.id === targetId && inScope(s.campusId, auth));
          let plan = !row ? loaded.plans?.find((p) => p.id === targetId && inScope(p.id, auth)) : null;
          if (!row && !plan) {
            await refresh(auth.session.key);
            row = loaded.submissions?.find((s) => s.id === targetId && inScope(s.campusId, auth));
            plan = !row ? loaded.plans?.find((p) => p.id === targetId && inScope(p.id, auth)) : null;
          }
          if (plan) {
            if (plan.status !== 'pending') throw new Notice('该校区申请已处理');
            const out = await save(auth.session, {
              op: 'reviewCampus',
              confirmed: true,
              id: plan.id,
              version: plan.version,
              verdict,
              ...(verdict === 'rejected' ? { note } : {}),
            });
            await refresh(auth.session.key);
            bridge.record('submission_review:campus');
            return reply({ ok: true, kind: 'campus', id: plan.id, verdict, result: out });
          }
          if (!row || !['pending', 'processing'].includes(row.status))
            throw new Notice('未找到待审核投稿或已被处理');
          if (verdict === 'approved') await ensureViewed(auth.session, row);
          const rows =
            row.kind === 'menu' && verdict === 'approved' && Array.isArray(payload.args?.rows)
              ? cleanPublishRows(payload.args.rows)
              : undefined;
          const cleanupPhoto = verdict === 'rejected' && payload.args?.cleanupPhoto !== false && row.kind !== 'merchant';
          const out = await save(auth.session, {
            op: 'review',
            confirmed: true,
            campusId: row.campusId,
            id: row.id,
            revision: row.revision || 0,
            status: row.status,
            verdict,
            ...(rows ? { rows } : {}),
            ...(verdict === 'rejected' ? { note, cleanupPhoto } : {}),
          });
          if (row.job)
            try {
              jobs.cancel(row.job);
            } catch {}
          await refresh(auth.session.key);
          bridge.record('submission_review:' + row.kind);
          return reply({ ok: true, id: row.id, kind: row.kind, verdict, result: out });
        } finally {
          writing = false;
        }
      }
      if (payload.name === 'admin_manage') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'agent');
        const op = typeof payload.args?.op === 'string' ? payload.args.op.trim() : '';
        if (!loaded) {
          loading ??= refresh(auth.session.key).finally(() => (loading = null));
          await loading;
        }
        if (op === 'plans_list') {
          return reply({
            total: loaded.plans.filter((p) => inScope(p.id, auth)).length,
            items: loaded.plans.filter((p) => inScope(p.id, auth)),
          });
        }
        if (op === 'accounts_list') {
          const items = (loaded.accounts || []).filter(
            (a) => a.root || !a.campusId || inScope(a.campusId, auth),
          );
          return reply({ total: items.length, items });
        }
        if (op === 'submission_image') {
          const subId = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
          const row = loaded.submissions?.find((s) => s.id === subId && inScope(s.campusId, auth));
          if (!row || !row.photo) throw new Notice('未找到带图片的投稿');
          const bytes = await download(row.photo, auth.session);
          auth.session.viewed.add(row.photo);
          return reply({
            id: row.id,
            title: row.title,
            kind: row.kind,
            status: row.status,
            mimeType: bytes[0] === 255 ? 'image/jpeg' : 'image/png',
            base64: bytes.toString('base64'),
          });
        }
        if (op === 'grant_admin') {
          if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
          const ref = typeof payload.args?.id === 'string' ? payload.args.id.trim() : '';
          const enabled = payload.args?.enabled;
          if (!ref || typeof enabled !== 'boolean') throw new Notice('请提供账号标识和 enabled 布尔值');
          const a = (loaded.accounts || []).find((x) => !x.root && (x.ref === ref || x.id === ref));
          if (!a) throw new Notice('未找到可授权的非主管理员账号');
          const previous = a.adminCampusIds || (a.adminCampusId ? [a.adminCampusId] : []);
          const campusIds = enabled ? payload.args?.campusIds || previous : [];
          const perms = enabled ? payload.args?.permissions || ['review', 'catalog'] : [];
          if (enabled && (!Array.isArray(campusIds) || !campusIds.length))
            throw new Notice('授权时请至少指定一个校区 campusIds');
          writing = true;
          try {
            const out = await save(auth.session, {
              op: 'role',
              confirmed: true,
              id: a.ref,
              enabled,
              grantVersion: a.grantVersion || 0,
              campusIds,
              previous,
              permissions: perms,
              issueLogin: !!payload.args?.issueLogin,
              confirmName: a.name,
            });
            await refresh(auth.session.key);
            bridge.record('admin_manage:grant_admin');
            return reply({ ok: true, name: a.name, enabled, result: out });
          } finally {
            writing = false;
          }
        }
        throw new Notice('不支持的 admin_manage 操作');
      }
      if (payload.name === 'exec_catalog') {
        const auth = bridge.authorize(req.headers['x-tool-key'], 'agent');
        if (writing || loading) throw new Notice('管理台正在同步或写入，请稍后重试');
        const action = typeof payload.args?.action === 'string' ? payload.args.action.trim() : '';
        const a = payload.args?.args || {};
        if (action === 'add_menu') {
          const winId = typeof a.id === 'string' ? a.id.trim() : '';
          if (!winId) throw new Notice('请提供窗口 ID');
          const sourceRows =
            !Array.isArray(a.rows) && a.poster && typeof a.poster === 'object'
              ? extractRowsFromPoster(a.poster)
              : a.rows;
          const rows = cleanPublishRows(sourceRows);
          if (rows.length > 300) throw new Notice('单次批量菜单请控制在 300 行以内');
          writing = true;
          try {
            let w = loaded?.windows?.find((x) => x.id === winId && !x.archived && inScope(x.campusId, auth));
            if (!w) {
              await refresh(auth.session.key);
              w = loaded?.windows?.find((x) => x.id === winId && !x.archived && inScope(x.campusId, auth));
            }
            if (!w) throw new Notice('未在已授权校区找到营业窗口');
            const existing = loaded.dishes.filter((d) => d.windowId === w.id && !d.archived);
            const diff = buildMenuDiff(existing, rows);
            if (!diff.updates.length)
              return reply({ ok: true, action, windowId: w.id, added: 0, updated: 0, unchanged: diff.unchanged });
            const result = await save(auth.session, {
              op: 'submit',
              kind: 'menu',
              campusId: w.campusId,
              windowId: w.id,
              rows: diff.updates,
              confirmed: true,
            });
            await refresh(auth.session.key);
            bridge.record('exec_catalog:add_menu');
            return reply({
              ok: true,
              action,
              windowId: w.id,
              added: diff.added,
              updated: diff.updated,
              unchanged: diff.unchanged,
              result,
            });
          } finally {
            writing = false;
          }
        }
        const directOps = new Set([
          'add_venue',
          'delete_window',
          'remove_floor',
          'remove_venue',
          'restore_venue',
          'undo_dish',
          'purge_dish',
          'withdraw',
          'submit_campus',
          'retire_campus',
          'restore_campus',
        ]);
        if (directOps.has(action)) {
          writing = true;
          try {
            if (!loaded) await refresh(auth.session.key);
            let cmd;
            if (action === 'add_venue') {
              const campusId = typeof (a.campusId || a.id) === 'string' ? (a.campusId || a.id).trim() : '';
              const name = typeof a.name === 'string' ? a.name.trim() : '';
              const venueKind = typeof a.kind === 'string' && a.kind.trim() ? a.kind.trim() : '食堂';
              const floor = typeof a.floor === 'string' && a.floor.trim() ? a.floor.trim() : venueKind === '食堂' ? '一楼' : '室外';
              const plan = loaded.plans.find((p) => p.id === campusId && p.status === 'approved' && inScope(p.id, auth));
              if (!plan || !name) throw new Notice('请提供有效已开通校区 ID 和场所名称');
              cmd = { op: 'submit', kind: 'venue', campusId, venueName: name, venueKind, floor };
            } else if (action === 'delete_window') {
              const w = loaded.windows.find((x) => x.id === a.id && !x.archived && inScope(x.campusId, auth));
              if (!w) throw new Notice('未找到在售窗口');
              cmd = { op: 'deleteWindow', id: w.id, campusId: w.campusId, confirmName: w.windowName };
            } else if (['remove_floor', 'remove_venue', 'restore_venue'].includes(action)) {
              const archived = action === 'restore_venue';
              const v = loaded.venues.find((x) => x.id === a.id && !!x.archived === archived && inScope(x.campusId, auth));
              if (!v) throw new Notice('未找到对应场所');
              const confirmName = v.displayName || v.name;
              const op = { remove_floor: 'removeFloor', remove_venue: 'removeVenue', restore_venue: 'restoreVenue' }[action];
              if (action === 'remove_floor' && (!a.floor || !v.floors?.includes(a.floor)))
                throw new Notice('请指定该场所的有效楼层');
              cmd = { op, id: v.id, campusId: v.campusId, confirmName, ...(action === 'remove_floor' ? { floor: a.floor } : {}) };
            } else if (action === 'undo_dish') {
              const rev = loaded.revisions.find((x) => x.id === a.id && x.dishId && !x.undone && inScope(x.campusId, auth));
              const d = rev && loaded.dishes.find((x) => x.id === rev.dishId && !x.archived);
              if (!rev || !d) throw new Notice('该变动不可撤回');
              cmd = { op: 'undoDish', id: rev.id, campusId: rev.campusId, confirmName: d.name };
            } else if (action === 'purge_dish') {
              const d = loaded.dishes.find((x) => x.id === a.id && x.archived && inScope(x.campusId, auth));
              if (!d) throw new Notice('请先下架该菜品再彻底删除');
              cmd = { op: 'purgeDish', id: d.id, campusId: d.campusId, confirmName: d.name, version: d.version || 0 };
            } else if (action === 'withdraw') {
              const s = loaded.submissions.find((x) => x.id === a.id && x.status === 'approved' && inScope(x.campusId, auth));
              if (!s) throw new Notice('未找到可撤回的已通过投稿');
              cmd = { op: 'withdraw', id: s.id, campusId: s.campusId, confirmName: s.title || s.windowName || s.venueName };
            } else if (action === 'submit_campus') {
              const school = typeof a.school === 'string' ? a.school.trim() : '';
              const name = typeof a.name === 'string' ? a.name.trim() : '';
              const city = typeof a.city === 'string' ? a.city.trim() : '';
              if (!school || !name || !city) throw new Notice('请提供 school、name 和 city');
              cmd = { op: 'submitCampus', school, name, city, source: typeof a.source === 'string' && a.source.trim() ? a.source.trim() : 'desktop' };
            } else {
              const wantArchived = action === 'restore_campus';
              const p = loaded.plans.find((x) => x.id === a.id && x.status === (wantArchived ? 'archived' : 'approved') && inScope(x.id, auth));
              if (!p) throw new Notice('未找到对应校区状态');
              cmd = { op: wantArchived ? 'restoreCampus' : 'retireCampus', id: p.id, confirmName: p.name };
            }
            const result = await save(auth.session, { ...cmd, confirmed: true });
            await refresh(auth.session.key);
            bridge.record('exec_catalog:' + action);
            return reply({ ok: true, action, result });
          } finally {
            writing = false;
          }
        }
        const allowedActions = new Set([
          'price',
          'dish_name',
          'add_dish',
          'archive_dish',
          'restore_dish',
          'window_name',
          'venue_name',
          'floor_name',
          'add_floor',
          'add_window',
          'activity',
        ]);
        if (!allowedActions.has(action)) throw new Notice('不支持的目录操作');
        writing = true;
        try {
          const { proposal } = ops.run(
            ops.project(loaded, auth.campusId),
            'propose_' + action,
            a,
          );
          const result = await save(auth.session, { ...proposal.command, confirmed: true });
          await refresh(auth.session.key);
          bridge.record('exec_catalog:' + action);
          return reply({ ok: true, action, target: proposal.target, result });
        } finally {
          writing = false;
        }
      }
      return reply(bridge.handle(req.headers['x-tool-key'], loaded, payload));
    } catch (e) {
      return reply({ error: e.message }, undefined, e instanceof Notice ? 400 : 403);
    }
  }
  if (
    req.headers.host !== base ||
    !req.url.startsWith('/' + token + '/') ||
    (req.headers.origin && req.headers.origin !== 'http://' + base)
  )
    return reply({}, undefined, 403);
  const route = req.url.slice(token.length + 2);
  try {
    if (route === 'mascot' || route === 'chef' || route === 'inspect')
      return reply(
        fs.readFileSync(
          path.join(
            __dirname,
            '../miniprogram/assets/fan-' +
              { mascot: 'peek', chef: 'lunch', inspect: 'inspect' }[route] +
              '.png',
          ),
        ),
        'image/png',
      );
    if (route === '' || ['ui.js', 'scope.js', 'workspace.js'].includes(route))
      return reply(
        fs.readFileSync(path.join(__dirname, route || 'index.html')),
        route ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
      );
    const post =
      req.method === 'POST' && req.headers.origin === 'http://' + base && req.headers['x-desk'] === '1';
    const sid = req.headers.cookie?.match(/(?:^|; )fxt=([0-9a-f]{64})(?:;|$)/)?.[1];
    if (route === 'login' && post) {
      if (authBusy || lock > Date.now()) return reply({ error: '请稍后再试' }, undefined, 429);
      authBusy = true;
      try {
        const { user, password } = JSON.parse(await readBody(req, 2048));
        const key = await login(user, password);
        if (!key) {
          if (++failed >= 5) {
            lock = Date.now() + 60000;
            failed = 0;
          }
          return reply({ error: '账号或密码不正确' }, undefined, 401);
        }
        if (loading || writing || waiting.size || timer) throw new Notice('请等待当前任务结束');
        await call(key, { op: 'ping' });
        loaded = null;
        photos.clear();
        accounts.clear();
        cache.clear();
        failed = 0;
        const id = randomBytes(32).toString('hex');
        bridge.stop();
        authState.clear();
        authState.set(id, { key, until: Date.now() + 1800000, viewed: new Set() });
        res.setHeader('Set-Cookie', 'fxt=' + id + '; HttpOnly; SameSite=Strict; Path=/' + token + '/');
        return reply({ ok: true });
      } finally {
        authBusy = false;
      }
    }
    const session = authState.get(sid);
    if (!session || Date.now() > session.until) {
      authState.delete(sid);
      return reply({ error: '请重新登录' }, undefined, 401);
    }
    session.until = Date.now() + 1800000;
    if (route === 'logout' && post) {
      authState.delete(sid);
      bridge.stop();
      loaded = null;
      return reply({ ok: true });
    }
    if (route === 'assistant') {
      if (post) {
        const { mode, id, dismiss } = JSON.parse(await readBody(req, 2048));
        if (dismiss) bridge.remove(session, dismiss);
        else if (mode === 'off') bridge.stop();
        else bridge.start(session, loaded, id, mode, server.address().port);
      }
      return reply(bridge.state(session));
    }
    if (route === 'session') return reply({ ok: true });
    if (route === 'write' && post) {
      if (writing || loading) throw new Notice('正在同步，请稍后重试');
      writing = true;
      try {
        const body = JSON.parse(await readBody(req, 800000));
        if (body?.op === 'publishWindowMenu') {
          if (!loaded || body.confirmed !== true) throw new Notice('请先刷新并确认操作');
          const row = loaded.submissions.find((s) => s.job && s.job === body.id);
          if (!row) throw new Notice('投稿已变更，请刷新');
          return reply(await publishWindowAndMenu(session, row, body.rows, body.id));
        }
        return reply(await save(session, body));
      } finally {
        writing = false;
      }
    }
    if (route === 'data' || route === 'refresh') {
      if (writing) throw new Notice('正在写入，请稍候');
      if (!loaded || route === 'refresh' || session.key.delegate)
        loading ??= refresh(session.key).finally(() => (loading = null));
      return reply(await (loading || loaded));
    }
    if (route.startsWith('picture/')) {
      const data = await download(route.slice(8), session);
      session.viewed.add(route.slice(8));
      return reply(data, data[0] === 255 ? 'image/jpeg' : 'image/png');
    }
    if (route === 'tasks') return reply(currentJobs());
    if (route === 'task' && post) {
      const { id, op, rows } = JSON.parse(await readBody(req, 90000));
      const row = loaded?.submissions.find((s) => s.job && s.job === id);
      if (!row) throw new Notice('投稿已变更，请刷新');
      if (op === 'cancel') {
        jobs.cancel(id);
        return reply({ ok: true });
      }
      if (
        op === 'edit' &&
        Array.isArray(rows) &&
        currentJobs().some((j) => j.id === id && j.state === 'review')
      )
        return reply(jobs.draft(id, rows));
      if (op === 'draft' && currentJobs().some((j) => j.id === id)) return reply({ rows: jobs.draft(id) });
      if (op !== 'queue' || row.status !== 'pending') throw new Notice('请核实投稿状态');
      jobs.queue(
        id,
        [row.venueName, row.floor, row.windowName].filter(Boolean).join(' · '),
        await download(row.photo, session),
      );
      return reply({ ok: true });
    }
    reply({}, undefined, 404);
  } catch (e) {
    console.error('请求未完成', route.split('/')[0], e.code || '');
    reply({ error: e instanceof Notice ? e.message : '操作未确认，请刷新核实云端状态' }, undefined, 502);
  }
});
if (require.main === module)
  server.listen(0, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/' + token + '/';
    console.log(url);
    if (process.argv.includes('--native')) process.stdin.on('end', () => process.exit()).resume();
    if (!process.argv.includes('--no-open'))
      require('child_process').spawn('explorer.exe', [url], { windowsHide: true });
  });
module.exports = { call, refresh, download, server, token, cleanPublishRows, buildMenuDiff };
