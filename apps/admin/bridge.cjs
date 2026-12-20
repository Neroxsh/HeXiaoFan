'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  ops = require('./operations.cjs');
const config = path.join(process.env.LOCALAPPDATA, 'FanXiaoTuan', 'bridge.json');
function create() {
  let active = null;
  function stop() {
    if (active)
      try {
        if (JSON.parse(fs.readFileSync(config)).token === active.token) fs.unlinkSync(config);
      } catch {}
    active = null;
  }
  function start(session, data, id, mode, port) {
    if (!['read', 'suggest', 'publish', 'agent'].includes(mode) || session.key.delegate)
      throw Error('需要主管理员授权');
    const targetId = mode === 'agent' && !id ? 'all' : id;
    const { campus } = ops.project(data, targetId);
    stop();
    const token = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(config), { recursive: true });
    fs.writeFileSync(config, JSON.stringify({ port, token }), { mode: 0o600 });
    active = {
      session,
      id: targetId,
      mode,
      campus,
      token,
      expires: mode === 'agent' ? null : Date.now() + 30 * 60000,
      proposals: [],
      history: [],
    };
  }
  function valid() {
    if (!active) return null;
    if (active.mode === 'agent' && active.session)
      active.session.until = Math.max(active.session.until, Date.now() + 1800000);
    if ((active.expires && active.expires < Date.now()) || active.session.until < Date.now()) stop();
    return active;
  }
  function state(session) {
    if (!valid() || active.session !== session) return { mode: 'off', proposals: [], history: [] };
    const { mode, id, campus, expires, proposals, history } = active;
    return { mode, id, campus, expires, proposals, history };
  }
  function remove(session, id) {
    if (valid() && active.session === session)
      active.proposals = active.proposals.filter((p) => p.id !== id);
  }
  function record(name) {
    if (!valid()) return;
    active.history.unshift({ name, time: Date.now() });
    active.history.length = Math.min(active.history.length, 50);
  }
  function isPersistent(session) {
    return Boolean(valid() && active.mode === 'agent' && active.session === session);
  }
  function authorize(token, requiredMode) {
    if (!valid() || active.token !== token) throw Error('请在管理台助手中心授权当前校区');
    if (requiredMode === 'agent' && active.mode !== 'agent')
      throw Error('请在管理台顶部点击「启用 Agent」');
    if (requiredMode === 'publish' && !['publish', 'agent'].includes(active.mode))
      throw Error('请在管理台助手中心开启「直接上架」或顶部「启用 Agent」');
    active.session.until = Date.now() + 1800000;
    return { session: active.session, campusId: active.id, mode: active.mode };
  }
  function handle(token, data, { name, args }) {
    if (!valid() || active.token !== token || !data) throw Error('请在管理台助手中心授权当前校区');
    active.session.until = Date.now() + 1800000;
    const result = ops.run(ops.project(data, active.id), name, args);
    if (result.proposal) {
      if (!['suggest', 'publish', 'agent'].includes(active.mode)) throw Error('当前仅允许查询');
      if (active.proposals.length >= 100) throw Error('请先处理积压建议');
      active.proposals.unshift(result.proposal);
    }
    record(name);
    return result.proposal ? { id: result.proposal.id, state: '待人工确认' } : result;
  }
  return { start, stop, handle, state, remove, authorize, record, isPersistent };
}
async function invoke(name, args) {
  if (!fs.existsSync(config)) throw Error('请先在管理台开启 Agent 或助手授权');
  const { port, token } = JSON.parse(fs.readFileSync(config));
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[a-f0-9]{64}$/.test(token))
    throw Error('本机授权失效');
  const timeout = ['menu_publish', 'window_set_poster', 'exec_catalog', 'campus_sync'].includes(name)
    ? 120000
    : ['menu_queue', 'menu_reject', 'menu_next'].includes(name)
      ? 45000
      : 8000;
  const response = await fetch('http://127.0.0.1:' + port + '/tools', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { 'x-tool-key': token },
    body: JSON.stringify({ name, args }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '请重新授权');
  return data;
}
module.exports = { create, invoke };
