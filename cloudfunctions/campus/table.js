// Invite-only, one active pair per host. A room never lists accounts or individual choices.
const { randomBytes } = require('node:crypto');
const { food } = require('./venue-types');
const checked = (ids, max = 12) => {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > max ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => typeof id !== 'string' || !/^[a-z0-9]{1,65}$/.test(id))
  )
    throw Error('请选择有效的菜品');
  return ids;
};
async function selection(store, ids, campusId) {
  const items = [],
    cache = new Map();
  for (const id of checked(ids)) {
    const d = await store.get('dishes', id);
    if (!d || d.archived || d.campusId !== campusId || !Number.isSafeInteger(d.price) || d.price < 0)
      continue;
    if (d.windowId && !cache.has(d.windowId)) cache.set(d.windowId, await store.get('windows', d.windowId));
    const w = cache.get(d.windowId);
    if (
      (d.windowId && (!w || w.archived || w.campusId !== campusId)) ||
      !food(d.venueKind) ||
      !food(w?.venueKind)
    )
      continue;
    const { venueName, venueId, venueKind, windowName, windowId, floor, name, price, portion } = d;
    items.push({
      id,
      campusId,
      venueName,
      venueId,
      venueKind: venueKind || w?.venueKind || '食堂',
      windowName,
      windowId: windowId || '',
      floor,
      name,
      price,
      portion: portion || '',
      windowLabel: w?.displayName || windowName || '',
    });
  }
  return items;
}
async function table(e, { store, actorId, hash, signedIn, whereCampus }) {
  if (e.action === 'checkPlate') return { items: await selection(store, e.ids, whereCampus(e.campusId)) };
  if (!actorId) throw Error('请先微信登录');
  if (e.action !== 'readPair') await signedIn();
  const expired = '邀请已结束，请重新发起';
  const now = Date.now();
  if (e.action === 'startPair') {
    const campusId = whereCampus(e.campusId),
      ids = checked(e.ids, 8),
      likes = checked(e.likes, 8);
    if (ids.length < 2 || likes.some((id) => !ids.includes(id))) throw Error('至少需要两道候选菜');
    if (!Number.isSafeInteger(e.budget) || e.budget < 0 || e.budget > 99999) throw Error('预算无效');
    const id = hash('pair-v1\n' + actorId),
      secret = randomBytes(18).toString('hex');
    return store.transaction(async (tx) => {
      const prior = await tx.get('plans', id);
      if (prior && (prior.type !== 'pair-v1' || prior.host !== actorId)) throw Error('无法创建邀请');
      if (prior && prior.createdAt > now - 3000) throw Error('请稍后重试');
      const items = await selection(tx, ids, campusId);
      if (items.length !== ids.length || items.some((x) => e.budget && x.price > e.budget))
        throw Error('菜单有变化，请重新选菜');
      const room = {
        prices: items.map((x) => x.price),
        id,
        type: 'pair-v1',
        campusId,
        host: actorId,
        proof: hash(secret),
        ids,
        likes,
        createdAt: now,
        expires: now + 7200000,
        budget: e.budget,
      };
      await tx.put('plans', id, room);
      return { invite: id + secret, expires: room.expires, status: 'waiting', campusId };
    });
  }
  if (typeof e.invite !== 'string' || !/^[a-f0-9]{64}$/.test(e.invite)) throw Error(expired);
  const id = e.invite.slice(0, 28);
  async function work(tx) {
    const r = await tx.get('plans', id);
    if (
      r?.type !== 'pair-v1' ||
      r.proof !== hash(e.invite.slice(28)) ||
      !Number.isFinite(r.expires) ||
      r.expires <= Date.now()
    )
      throw Error(expired);
    const host = r.host === actorId,
      meta = { campusId: r.campusId, expires: r.expires, budget: r.budget, host };
    if (e.action === 'cancelPair') {
      if (!host) throw Error('仅发起人可结束');
      await tx.put('plans', id, { id, type: r.type, host: r.host, createdAt: r.createdAt, expires: 0 });
      return { status: 'closed' };
    }
    if (r.guest && !host && r.guest !== actorId) throw Error('已有人参加');
    if (e.action === 'acceptPair' && host) throw Error('请让好友选择');
    if (host && !r.guest) return { ...meta, status: 'waiting' };
    const items = (await selection(tx, r.ids, r.campusId)).filter((x) => !r.budget || x.price <= r.budget);
    if (r.guest) return { ...meta, status: 'result', items: items.filter((x) => r.match.includes(x.id)) };
    if (items.length !== r.ids.length || (r.prices && items.some((x, i) => x.price !== r.prices[i])))
      throw Error('菜单有变化，请重新发起');
    if (e.action === 'readPair') return { ...meta, status: 'choose', items };
    const likes = checked(e.likes, 8);
    if (likes.some((x) => !r.ids.includes(x))) throw Error('请从本次候选中选择');
    const match = r.ids.filter((x) => likes.includes(x) && r.likes.includes(x));
    await tx.put('plans', id, { ...r, likes: [], guest: actorId, match });
    return { ...meta, status: 'result', items: items.filter((x) => match.includes(x.id)) };
  }
  return e.action === 'readPair' ? work(store) : store.transaction(work);
}
module.exports = { table };
