'use strict';
// Reuse the existing private plans collection. Dedicated types and deterministic IDs never overlap meal plans.
const {seeds,universities}=require('./registry');
const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const clean = (v, max) => {
  if (typeof v !== 'string' || /[\x00-\x1f\u200b-\u200f\u202a-\u202e\ufeff]/.test(v))
    throw Error('请检查输入');
  const s = v.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (s.length > max || !s) throw Error('请填写完整信息并检查长度');
  return s;
};
const publicRow = ({ id, schoolId, school, name, city }) => ({ id, schoolId, school, name, city });
const type = 'campus-v1';
async function directory(e, { store, actorId, admin, hash, moderation, signedIn }) {
  const after = typeof e.after === 'string' && /^c[a-f0-9]{28}$/.test(e.after) ? e.after : undefined;
  if (e.action === 'campusSearch') {
    const contains = norm(typeof e.query === 'string' ? e.query.slice(0, 60) : '');
    const preset = after ? [] : seeds.filter((c) => norm(c.school + c.name + c.city).includes(contains));
    const rows = await store.list(
      'plans',
      { type, status: 'approved' },
      { contains, limit: 21, cursor: after },
    );
    return {
      items: [...preset, ...rows.slice(0, 20).map(publicRow)],
      next: rows.length > 20 ? rows[19].id : null,
    };
  }
  await signedIn();
  if (e.action === 'campusRequests') {
    if (e.queue && !admin) throw Error('仅管理员可审核');
    const filter = e.queue ? { type, status: 'pending' } : { type, owner: actorId };
    const rows = await store.list('plans', filter, { limit: 21, cursor: after });
    return {
      items: rows
        .slice(0, 20)
        .map((r) => ({
          ...publicRow(r),
          status: r.status,
          source: r.source,
          version: r.version,
          note: r.note || '',
        })),
      next: rows.length > 20 ? rows[19].id : null,
    };
  }
  if (e.action === 'submitCampus') {
    const school = clean(e.school, 50),
      name = clean(e.name, 32),
      city = clean(e.city, 24),
      source = clean(e.source, 160);
    const canonical = (s) => norm(s).replace(/校区$/, '');
    if (norm(school).length < 2 || !canonical(name) || source.length < 4)
      throw Error('请核实学校、校区和公开来源');
    if (seeds.some((c) => norm(c.school) === norm(school) && canonical(c.name) === canonical(name)))
      throw Error('这个校区已收录');
    const schoolId = norm(school) === '河南大学' ? 'henu' : 's' + hash(norm(school));
    const id = 'c' + hash(schoolId + '|' + canonical(name));
    if (!moderation) throw Error('内容检查暂不可用');
    await moderation([school, name, city, source].join(' '));
    return store.transaction(async (tx) => {
      const prior = await tx.get('plans', id);
      if (prior && (prior.type !== type || prior.status !== 'rejected'))
        throw Error(prior.status === 'pending' ? '该校区已在审核中' : '这个校区已收录');
      const now = Date.now(),
        day = new Date(now + 28800000).toISOString().slice(0, 10);
      const qid = 'q' + hash('school:' + actorId + day),
        quota = await tx.get('plans', qid);
      if (quota?.count >= 5) throw Error('今天已提交 5 次');
      await tx.put('plans', qid, { id: qid, type: 'campus-limit', count: (quota?.count || 0) + 1 });
      const version = (prior?.version || 0) + 1;
      await tx.put('plans', id, {
        id,
        type,
        school,
        schoolId,
        name,
        city,
        source,
        version,
        owner: actorId,
        status: 'pending',
        createdAt: now,
        search: norm(school + name + city),
      });
      return { id, version };
    });
  }
  if (!admin) throw Error('仅管理员可审核');
  if (
    typeof e.id !== 'string' ||
    !/^c[a-f0-9]{28}$/.test(e.id) ||
    !['approved', 'rejected'].includes(e.verdict)
  )
    throw Error('无效申请或审核结果');
  const note = e.verdict === 'rejected' ? clean(e.note, 100) : '';
  if (note) {
    if (!moderation) throw Error('内容检查暂不可用');
    await moderation(note);
  }
  return store.transaction(async (tx) => {
    const r = await tx.get('plans', e.id);
    if (r?.type !== type || r.status !== 'pending' || e.version !== r.version)
      throw Error('申请已变更，请刷新');
    const next = { ...r, status: e.verdict, note, reviewer: actorId, reviewedAt: Date.now() };
    await tx.put('plans', r.id, next);
    const rid = 'campus' + hash(r.id + ':' + r.version);
    await tx.put('revisions', rid, { ...next, id: rid, action: 'campusReview', targetId: r.id });
    return { ok: true };
  });
}
const scoped = new Set([
  'dishes',
  'windows',
  'venues',
  'ratingStats',
  'submissions',
  'plans',
  'revisions',
  'ranking',
  'planCounts',
]);
function isolate(store, scope) {
  function check(name, row) {
    if (
      row?.campusId &&
      scoped.has(name) &&
      (scope ? row.campusId !== scope : !seeds.some((x) => x.id === row.campusId))
    )
      throw Error('请切换到对应校区');
    return row;
  }
  const wrap = (db) => ({
    ...db,
    async get(name, id) {
      return check(name, await db.get(name, id));
    },
    async put(name, id, row) {
      check(name, row);
      return db.put(name, id, row);
    },
    async list(name, filter, options) {
      if (!scope && ['submissions', 'revisions'].includes(name) && !filter.campusId)
        return (await db.list(name, filter, options)).filter(
          (r) => !r.campusId || seeds.some((x) => x.id === r.campusId),
        );
      check(name, filter);
      return db.list(name, filter, options);
    },
  });
  return { ...wrap(store), transaction: (fn) => store.transaction((tx) => fn(wrap(tx))) };
}

module.exports = { universities, directory, isolate, seeds };
