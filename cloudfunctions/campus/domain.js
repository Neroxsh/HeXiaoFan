const { createHash, randomBytes } = require('node:crypto');
const seed = require('./seed.json');

const campuses = new Set(['jinming', 'minglun', 'longzihu']);
const floors = new Set(['一楼', '二楼', '三楼', '四楼', '五楼', '地下一楼', '室外']);
const labels = { student: '学生', merchant: '商家', admin: '管理员' };
const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 28);
const id = () => Date.now().toString(36) + randomBytes(9).toString('hex');
const key = (value) => text(value, 65);
const text = (value, size = 40) => typeof value === 'string' ? value.normalize('NFKC').trim().slice(0, size) : '';
const searchText = (value) => text(value, 100).toLowerCase().replace(/\s+/g, '');
const money = (value) => {
  const raw = text(value, 8);
  if (!raw) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(raw)) throw Error('价格格式不正确');
  const [whole, cents = ''] = raw.split('.');
  return Number(whole) * 100 + Number(cents.padEnd(2, '0'));
};
const labelPrice = (price) => price === null ? '—' : '¥' + (price / 100).toFixed(price % 100 ? 2 : 0);
const accountOutput = (account, role) => account && ({
  name: account.name, role, roleLabel: labels[role], venueId: account.venueId, venueName: account.venueName, floor: account.floor, windowName: account.windowName
});

function splitPage(items, size) {
  const result = items.slice(0, size);
  return { items: result, next: items.length > size ? result.at(-1).id : null };
}

function menuRows(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 30) throw Error('请填写 1–30 项菜品');
  const rows = input.map((row) => {
    const name = text(row?.name);
    if (!name) throw Error('请填写菜名或删除空白项');
    if (typeof row.price !== 'string') throw Error('价格格式不正确');
    const price = money(row.price);
    return { name, price, priceLabel: labelPrice(price) };
  });
  if (new Set(rows.map(({ name }) => searchText(name))).size !== rows.length) throw Error('请合并重复菜名');
  return rows;
}

function handler({ store, recognize, media, isAdmin, openId, source = 'wechat' }) {
  const actorId = openId ? hash(openId) : '';
  const pseudonym = actorId ? '河大学生 ' + actorId.slice(0, 4).toUpperCase() : '';
  const admin = Boolean(openId && isAdmin(openId));
  const account = () => actorId ? store.get('accounts', actorId) : null;
  const roleFor = (user) => admin ? 'admin' : user?.approvedMerchant ? 'merchant' : 'student';
  async function signedIn() {
    const user = await account();
    if (!user) throw Error('请先微信登录');
    return user;
  }
  async function allVenues(campusId) {
    const initial = seed.filter((item) => item.campusId === campusId);
    const rows = await store.list('venues', { campusId }, { limit: 100 });
    const merged = new Map(initial.map((v) => [v.id, v]));
    for (const v of rows) if (v.approved) merged.set(v.id, v);
    return [...merged.values()].map(({ id, name, campusId, kind, floors }) => ({ id, name, campusId, kind, floors }));
  }
  async function ownedFile(fileID, repository = store) {
    const filePath = media.path(fileID);
    if (!filePath) throw Error('请选择有效的上传文件');
    const ticket = await repository.get('uploads', filePath);
    if (!ticket || ticket.owner !== actorId || Date.now() - ticket.createdAt > 1000 * 60 * 60 * 24) throw Error('上传文件无效或已经过期');
    return ticket;
  }
  async function photos(rows) {
    const files = [...new Set(rows.map((row) => row.fileID || row.photoFile).filter(Boolean))];
    const urls = files.length ? await media.urls(files) : {};
    return rows.map(({ fileID, photoFile, owner, ...row }) => ({ ...row, photo: urls[fileID || photoFile] || '' }));
  }
  function whereCampus(value) {
    if (!campuses.has(value)) throw Error('请选择校区');
    return value;
  }
  async function readDishes(event) {
    const campusId = whereCampus(event.campusId);
    const venueId = key(event.venueId);
    const floor = text(event.floor);
    const windowName = text(event.window);
    const query = searchText(event.query);
    const base = { campusId, ...(venueId ? { venueId } : {}), ...(floor ? { floor } : {}) };
    const where = { ...base, ...(windowName ? { windowName } : {}) };
    const pageSize = 24;
    const options = { limit: pageSize + 1, cursor: key(event.after), contains: query };
    const rows = await store.list('dishes', where, options);
    const { items, next } = splitPage(rows, pageSize);
    let windows = [];
    if (venueId) {
      const places = await store.list('windows', base, { limit: 70 });
      windows = places.map((item) => item.windowName);
    }
    return { items: await photos(items), next, windows };
  }
  async function createSubmission(event) {
    const user = await signedIn();
    const kind = event.kind;
    if (!['menu', 'venue', 'photo', 'merchant'].includes(kind)) throw Error('请选择上传类型');
    const dish = kind === 'photo' && await store.get('dishes', key(event.dishId));
    if (kind === 'photo' && !dish) throw Error('这道菜已不可查看');
    const campusId = whereCampus(dish ? dish.campusId : event.campusId);
    const venueIdInput = key(event.venueId);
    const knownVenues = await allVenues(campusId);
    const existing = knownVenues.find((venue) => kind === 'venue' ? searchText(venue.name) === searchText(event.venueName) : venue.id === venueIdInput);
    const venueName = dish ? dish.venueName : (existing?.name || text(event.venueName));
    const venueId = dish ? dish.venueId : (existing?.id || hash(campusId + '\n' + searchText(venueName)));
    const venueKind = existing?.kind || (event.venueKind === '小吃街' ? '小吃街' : '食堂');
    const floor = dish ? dish.floor : text(event.floor);
    const windowName = dish ? dish.windowName : text(event.windowName);
    const contact = kind === 'merchant' ? text(event.contact, 48) : '';
    const fileID = kind === 'venue' ? '' : text(event.fileID, 300);
    if (!venueName || !floors.has(floor)) throw Error('请填写场所和楼层');
    if (['menu', 'merchant'].includes(kind) && !windowName) throw Error('请填写窗口或门店名称');
    if (kind === 'merchant' && (!existing || !contact)) throw Error('请选择已收录场所并填写联系方式');
    if (roleFor(user) === 'merchant' && kind === 'menu' && (user.venueId !== venueId || user.floor !== floor || user.windowName !== windowName)) {
      throw Error('认证商家仅可更新自己窗口的菜单');
    }
    const rows = kind === 'menu' ? menuRows(event.rows) : [];
    if (fileID) { await ownedFile(fileID); await media.check(fileID); }
    let submissionId = id();
    await store.transaction(async (tx) => {
      if (kind !== 'venue') {
        const ticket = await ownedFile(fileID, tx);
        if (ticket.submissionId) { submissionId = ticket.submissionId; return; }
        await tx.put('uploads', ticket.id, { ...ticket, submissionId });
      }
      await tx.put('submissions', submissionId, {
        id: submissionId, owner: actorId, createdAt: Date.now(), status: 'pending', kind, campusId, venueId, venueName, venueKind, floor,
        windowName, contact, rows, fileID, dishId: dish ? dish.id : '', title: dish ? dish.name : (windowName || venueName),
        location: [venueName, floor, windowName].filter(Boolean).join(' · '), note: ''
      });
    });
    return { id: submissionId };
  }
  async function review(event) {
    await signedIn();
    if (!admin) throw Error('仅管理员可以审核');
    const verdict = event.verdict;
    if (!['approved', 'rejected'].includes(verdict)) throw Error('请选择审核结果');
    const submissionId = key(event.id);
    await store.transaction(async (tx) => {
      const entry = await tx.get('submissions', submissionId);
      if (!entry || entry.status !== 'pending') throw Error('此记录已经处理');
      if (verdict === 'approved') {
        const { kind, campusId, venueId, venueName, venueKind, floor, windowName } = entry;
        if (kind === 'venue' || kind === 'menu') {
          const place = await tx.get('venues', venueId) || seed.find((item) => item.id === venueId);
          await tx.put('venues', venueId, { id: venueId, campusId, name: venueName, kind: venueKind,
            floors: [...new Set([...(place?.floors || []), floor])], approved: true });
        }
        if (kind === 'menu') {
          const windowId = hash([venueId, floor, windowName].join('\n'));
          await tx.put('windows', windowId, { id: windowId, campusId, venueId, floor, windowName });
          for (const row of entry.rows) {
            const dishId = hash(windowId + '\n' + searchText(row.name));
            const previous = await tx.get('dishes', dishId);
            await tx.put('dishes', dishId, { id: dishId, campusId, venueId, venueName, floor, windowName,
              name: row.name, price: row.price, photoFile: previous?.photoFile || '',
              search: [row.name, venueName, floor, windowName].map(searchText).join(' ') });
          }
        }
        if (kind === 'photo') {
          const dish = await tx.get('dishes', entry.dishId);
          if (!dish) throw Error('菜品已不存在');
          await tx.put('dishes', dish.id, { ...dish, photoFile: entry.fileID });
        }
        if (kind === 'merchant') {
          const user = await tx.get('accounts', entry.owner);
          if (!user) throw Error('申请账号已不存在');
          await tx.put('accounts', entry.owner, { ...user, approvedMerchant: true, venueId, venueName, floor, windowName });
        } else {
          const rankId = hash(campusId + '\n' + entry.owner);
          const rank = await tx.get('ranking', rankId);
          await tx.put('ranking', rankId, { id: rankId, campusId, name: '河友 ' + entry.owner.slice(0, 4).toUpperCase(), count: (rank?.count || 0) + 1 });
        }
      }
      await tx.put('submissions', submissionId, { ...entry, status: verdict, note: text(event.note, 100), reviewedAt: Date.now() });
    });
    return { ok: true };
  }
  return async function run(event = {}) {
    if (event.action === 'venues') return allVenues(whereCampus(event.campusId));
    if (event.action === 'dishes') return readDishes(event);
    if (event.action === 'dish') {
      const dish = await store.get('dishes', key(event.id));
      return { dish: dish ? (await photos([dish]))[0] : null };
    }
    if (event.action === 'random') {
      const where = { campusId: whereCampus(event.campusId) };
      const count = await store.count('dishes', where);
      const rows = count ? await store.list('dishes', where, { limit: 1, offset: Math.floor(Math.random() * count) }) : [];
      return { dish: (await photos(rows))[0] || null };
    }
    if (event.action === 'ranking') {
      const rows = await store.list('ranking', { campusId: whereCampus(event.campusId) }, { limit: 50, ranking: true });
      return rows.map(({ id, name, count }) => ({ id, name, count }));
    }
    if (event.action === 'account') {
      const user = await account();
      return { account: accountOutput(user, roleFor(user)) };
    }
    if (event.action === 'login') {
      if (!actorId) throw Error('未获微信身份，请重新打开小程序');
      if (source === 'preview' && !['student', 'merchant', 'admin'].includes(openId.slice(8))) throw Error('无效调试身份');
      const user = await store.transaction(async (tx) => {
        const existing = await tx.get('accounts', actorId);
        if (existing) return existing;
        const created = { id: actorId, name: admin ? '管理员' : pseudonym, approvedMerchant: source === 'preview' && openId === 'preview-merchant',
          ...(source === 'preview' && openId === 'preview-merchant' ? { venueId: 'beiyuan', venueName: '北苑餐厅', floor: '一楼', windowName: '预览窗口' } : {}) };
        await tx.put('accounts', actorId, created);
        return created;
      });
      return { account: accountOutput(user, roleFor(user)) };
    }
    if (event.action === 'ticket') {
      await signedIn();
      const token = id();
      await store.put('uploads', token, { id: token, owner: actorId, createdAt: Date.now() });
      return { path: 'incoming/' + token + '.jpg' };
    }
    if (event.action === 'recognize') {
      await signedIn();
      const fileID = text(event.fileID, 300);
      await ownedFile(fileID);
      const day = Math.floor((Date.now() + 28800000) / 86400000);
      const quotaId = hash(actorId + '\n' + day);
      const rows = await store.transaction(async (tx) => {
        const ticket = await ownedFile(fileID, tx);
        if (ticket.ocrRows) return ticket.ocrRows;
        if (ticket.ocrStartedAt && Date.now() - ticket.ocrStartedAt < 90000) throw Error('已在识别，请稍后重试');
        const quota = await tx.get('ocrQuota', quotaId);
        if ((quota?.count || 0) >= 12) throw Error('今日识别次数已用完');
        await tx.put('ocrQuota', quotaId, { id: quotaId, count: (quota?.count || 0) + 1 });
        await tx.put('uploads', ticket.id, { ...ticket, ocrStartedAt: Date.now() });
        return null;
      });
      if (rows) return { rows };
      try {
        const recognized = await recognize(fileID);
        await store.transaction(async (tx) => {
          const ticket = await ownedFile(fileID, tx);
          await tx.put('uploads', ticket.id, { ...ticket, ocrStartedAt: 0, ocrRows: recognized });
        });
        return { rows: recognized };
      } catch (error) {
        await store.transaction(async (tx) => {
          const ticket = await ownedFile(fileID, tx);
          await tx.put('uploads', ticket.id, { ...ticket, ocrStartedAt: 0 });
        });
        throw error;
      }
    }
    if (event.action === 'submit') return createSubmission(event);
    if (event.action === 'history' || event.action === 'queue') {
      await signedIn();
      if (event.action === 'queue' && !admin) throw Error('仅管理员可以审核');
      const filter = event.action === 'queue' ? { status: 'pending' } : { owner: actorId };
      const list = await store.list('submissions', filter, { limit: 25, cursor: key(event.after), descending: true });
      const page = splitPage(list, 24);
      return { ...page, items: await photos(page.items) };
    }
    if (event.action === 'review') return review(event);
    throw Error('功能不可用');
  };
}

module.exports = { handler, menuRows, hash };
