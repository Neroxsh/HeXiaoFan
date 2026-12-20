'use strict';
const { known } = require('./registry');
function scopes(a) {
  if (!a?.desktopAdmin) return [];
  return Array.isArray(a.adminCampusIds) ? a.adminCampusIds : a.adminCampusId ? [a.adminCampusId] : [];
}
function permissions(a) {
  return a?.adminPermissions || ['review', 'catalog'];
}
function isCampusAdmin(actor, event) {
  const scope = event.scopeCampus || event.campusId;
  if (
    !scope ||
    !scopes(actor).includes(scope) ||
    (event.campusId && event.campusId !== scope) ||
    ['reviewCampus', 'campusRequests', 'submitCampus', 'campusSearch'].includes(event.action)
  )
    return false;
  const p = permissions(actor);
  if (['queue', 'review', 'queueNews', 'reviewNews'].includes(event.action)) return p.includes('review');
  if (['submit', 'adminCatalog', 'uploadImage'].includes(event.action))
    return p.includes('catalog') && event.op !== 'deleteWindow';
  return true;
}
function authorize(actor, c) {
  if (!actor) return;
  const ids = scopes(actor),
    p = permissions(actor);
  if (!ids.length) throw Error('授权已失效');
  if (['snapshot', 'ping', 'pictures'].includes(c.op)) return;
  if (!ids.includes(c.campusId)) throw Error('没有该校区权限');
  if (c.op === 'review' && p.includes('review')) return;
  if (
    p.includes('catalog') &&
    [
      'submit',
      'deleteDish',
      'restoreDish',
      'removeFloor',
      'restoreVenue',
      'removeVenue',
      'undoDish',
      'withdraw',
      'setWindowPhoto',
      'setDishPhoto',
    ].includes(c.op)
  )
    return;
  throw Error('需要主管理员或相应操作权限');
}
async function grant(tx, a, c) {
  const before = scopes(a).slice().sort();
  const prev = Array.isArray(c.previous) ? c.previous : c.previous ? [c.previous] : [];
  if (
    !a ||
    a.id !== c.id ||
    (!a.desktopAdmin && !c.enabled) ||
    JSON.stringify(before) !== JSON.stringify([...prev].sort()) ||
    a.name !== c.confirmName ||
    ((a.grantVersion || 0) !== (c.grantVersion || 0) && Array.isArray(c.previous))
  )
    throw Error('账号或权限已变化，请刷新');
  const ids = c.enabled ? c.campusIds || [c.campusId] : [],
    p = c.enabled ? c.permissions || ['review', 'catalog'] : [];
  if (
    !Array.isArray(ids) ||
    ids.length > 100 ||
    (c.enabled && !ids.length) ||
    new Set(ids).size !== ids.length ||
    !Array.isArray(p) ||
    (c.enabled && !p.length) ||
    p.some((k) => !['review', 'catalog'].includes(k))
  )
    throw Error('请核实校区和操作权限');
  for (const id of ids) {
    if (known(id)) continue;
    const r = typeof id === 'string' && /^c[a-f0-9]{28}$/.test(id) && (await tx.get('plans', id));
    if (r?.type !== 'campus-v1' || r.status !== 'approved') throw Error('请选择已开通校区');
  }
  const key = c.enabled ? c.loginKey || a.deskKey || '' : '';
  if (key && !/^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$/.test(key)) throw Error('无效的管理台登录凭据');
  const { adminCampusId, ...rest } = a;
  await tx.put('accounts', c.id, {
    ...rest,
    desktopAdmin: c.enabled,
    adminCampusIds: ids,
    adminPermissions: p,
    deskKey: key,
    grantVersion: (a.grantVersion || 0) + 1,
  });
  return { before, after: ids };
}
module.exports = { grant, scopes, permissions, authorize, isCampusAdmin };
