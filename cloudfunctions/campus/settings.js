'use strict';
// Only editorial data. Access control, billing, feature flags and routing stay in code.
function settingsService({ store, admin, signedIn, actorId, moderation, whereCampus, allVenues, id }) {
  const empty = { version: 0, notice: '', until: '', pin: '', keywords: [] };
  const current = async (db, campusId) => (await db.get('revisions', 'home' + campusId))?.value || empty;
  const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  async function read(e) {
    const campusId = whereCampus(e.campusId),
      value = await current(store, campusId);
    if (e.action === 'homeSettings')
      return { ...value, notice: value.until && value.until < today() ? '' : value.notice };
    await signedIn();
    if (!admin) throw Error('仅管理员可维护首页');
    const history = await store.list(
      'revisions',
      { campusId, action: 'homeChange' },
      { limit: 15, descending: true }
    );
    return { value, history: history.map(({ value, createdAt }) => ({ value, createdAt })) };
  }
  async function save(e) {
    await signedIn();
    if (!admin) throw Error('仅管理员可维护首页');
    const campusId = whereCampus(e.campusId);
    const input = e.value;
    if (!input || !Array.isArray(input.keywords) || input.keywords.length > 4)
      throw Error('最多设置四个搜索词');
    function plain(v, n) {
      if (typeof v !== 'string' || v.length > n || /[<>\x00-\x1f]|https?:|www\./i.test(v))
        throw Error('请填写长度合适的纯文本，不支持链接');
      return v.trim();
    }
    const notice = plain(input.notice, 80),
      until = plain(input.until, 10),
      pin = plain(input.pin, 65);
    if (
      until &&
      (!/^\d{4}-\d\d-\d\d$/.test(until) ||
        !Number.isFinite(Date.parse(until)) ||
        new Date(until).toISOString().slice(0, 10) !== until ||
        until < today())
    )
      throw Error('请选择今天或之后的有效日期');
    if (pin && !(await allVenues(campusId)).some((v) => v.id === pin)) throw Error('置顶场所不在本校区');
    const keywords = [...new Set(input.keywords.map((k) => plain(k, 10)).filter(Boolean))];
    const content = [notice, ...keywords].join(' ').trim();
    if (content) {
      if (!moderation) throw Error('文字安全检查不可用');
      await moderation(content);
    }
    return store.transaction(async (tx) => {
      const prev = await current(tx, campusId);
      if (prev.version !== e.version) throw Error('配置已更新，请刷新后重试');
      const value = { version: prev.version + 1, notice, until: notice ? until : '', pin, keywords };
      const rid = id(),
        createdAt = Date.now(),
        key = 'home' + campusId;
      await tx.put('revisions', rid, {
        id: rid,
        campusId,
        action: 'homeChange',
        actorId,
        createdAt,
        value,
      });
      await tx.put('revisions', key, { id: key, campusId, action: 'homeCurrent', createdAt, value });
      return { value };
    });
  }
  return { read, save };
}
module.exports = { settingsService };
