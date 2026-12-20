// Window succession is a reviewable change, independent of spelling corrections.
// Keep the prior window and its related documents intact. Never transfer credentials or reviews.
const { standalone } = require('./venue-types');
const seed = require('./seed.json');
const captions = { move: '迁址', replace: '换店', close: '停业' };
const label = (w) => w.displayName || w.windowName;
const place = async (tx, id) => (await tx.get('venues', id)) || seed.find((v) => v.id === id);
async function check(tx, change, campusId, hash) {
  const before = await tx.get('windows', change.from);
  if (
    !before ||
    before.archived ||
    before.campusId !== campusId ||
    standalone(before.venueKind) ||
    label(before) !== change.name
  )
    throw Error('原窗口有变化，请重新选择');
  if (!Object.hasOwn(captions, change.op)) throw Error('请选择变迁类型');
  if (change.op === 'close') return { before };
  const v = await place(tx, change.venueId);
  if (
    !v ||
    v.campusId !== campusId ||
    standalone(v.kind) ||
    v.archived ||
    !v.floors?.includes(change.floor) ||
    !change.windowName
  )
    throw Error('请选择本校区有效的场所和楼层');
  if (
    change.op === 'move' &&
    v.id === before.venueId &&
    before.floor === change.floor &&
    change.windowName === label(before)
  )
    throw Error('新位置与原位置相同');
  if (change.op === 'replace' && (v.id !== before.venueId || before.floor !== change.floor))
    throw Error('换店请保留原位置');
  const key = hash([v.id, change.floor, change.windowName].join('\n'));
  if (key === before.id || (await tx.get('windows', key)) || (await tx.get('merchantClaims', key)))
    throw Error('目标窗口已存在或有历史记录，请核对名称');
  return {
    before,
    after: {
      id: key,
      campusId,
      venueId: v.id,
      venueName: v.name,
      venueKind: v.kind || '食堂',
      floor: change.floor,
      windowName: change.windowName,
      photoFile: '',
    },
  };
}
async function propose(input, { operationKey, user, actorId, admin, hash, id, store, whereCampus, text, moderation }) {
  const campusId = whereCampus(input.campusId);
  const from = text(input.from, 65),
    op = input.op;
  const old = await store.get('windows', from);
  if (!old || old.archived || old.campusId !== campusId || standalone(old.venueKind))
    throw Error('请选择已有窗口');
  if (
    user.approvedMerchant &&
    !admin &&
    hash([user.venueId, user.floor, user.windowName].join('\n')) !== old.id
  )
    throw Error('仅可维护认证窗口');
  if (!Object.hasOwn(captions, op) || typeof op !== 'string') throw Error('请选择变迁类型');
  const remark = text(input.remark, 200);
  const change = { from, op, name: label(old) };
  if (op !== 'close') {
    change.venueId = op === 'replace' ? old.venueId : text(input.toVenue, 65);
    change.floor = op === 'replace' ? old.floor : text(input.toFloor);
    change.windowName = text(input.toName, 32);
  }
  if (!moderation) throw Error('文字安全检查不可用');
  await moderation([change.windowName, remark, captions[op]].filter(Boolean).join(' '));
  const sid = id();
  await store.transaction(async (tx) => {
    const { before, after } = await check(tx, change, campusId, hash);
    const location = [before.venueName, before.floor, label(before)].join(' · ');
    const destination = after ? [after.venueName, after.floor, after.windowName].join(' · ') : '停止营业';
    await tx.put('submissions', sid, {
      id: sid,
      kind: 'windowChange',
      owner: actorId,
      ...(operationKey?{operationKey}:{}),
      campusId,
      venueId: before.venueId,
      venueKind: before.venueKind || '食堂',
      venueName: before.venueName,
      floor: before.floor,
      windowName: before.windowName,
      createdAt: Date.now(),
      status: 'pending',
      revision: 1,
      title: label(before) + ' · ' + captions[op],
      change,
      location,
      destination,
      rows: [],
      deletedIds: [],
      note: '',
      remark,
    });
  });
  return { id: sid };
}
async function approve(tx, entry, { actorId, hash, id }) {
  const { before, after } = await check(tx, entry.change, entry.campusId, hash);
  const when = Date.now(),
    rid = id();
  if (after) {
    await tx.put('windows', after.id, { ...after, previousWindow: before.id, openedAt: when });
    entry.publishedWindow = after.id;
  }
  await tx.put('windows', before.id, {
    ...before,
    archived: true,
    archivedBy: actorId,
    archivedAt: when,
    changeType: entry.change.op,
    nextWindow: after?.id || '',
  });
  await tx.put('revisions', rid, {
    id: rid,
    action: 'windowChange',
    createdAt: when,
    submissionId: entry.id,
    campusId: entry.campusId,
    targetId: before.id,
    actorId,
    before: entry.location,
    label: entry.destination,
  });
}
module.exports = { propose, approve };
