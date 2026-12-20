'use strict';
const $ = (s) => document.querySelector(s),
  node = (tag, txt) => {
    const n = document.createElement(tag);
    if (txt != null) n.textContent = txt;
    return n;
  };
const scopeView = directoryView();
const tabs = {
  overview: '工作台',
  submissions: '审核收件箱',
  photos: '照片工作台',
  venues: '场所',
  windows: '窗口',
  dishes: '菜品',
  plans: '学校与校区',
  accounts: '用户',
  admins: '管理员',
  revisions: '操作记录',
};
const labels = {
  location: '学校 · 校区',
  venueName: '场所',
  floor: '楼层',
  windowName: '窗口',
  name: '名称',
  title: '投稿',
  kind: '类别',
  author: '投稿人',
  status: '状态',
  date: '日期',
  price: '价格',
  id: '编号',
  role: '身份',
  school: '学校',
  city: '城市',
  action: '操作',
  floors: '楼层',
  archived: '状态',
};
const fields = {
  submissions: 'kind title location venueName author date status',
  photos: 'title author venueName date status',
  venues: 'name kind location floors',
  windows: 'windowName location venueName floor archived',
  dishes: 'name price windowName venueName location archived',
  plans: 'school name city status',
  accounts: 'name id role venueName windowName',
  admins: 'name id role',
  revisions: 'date location action name',
};
const actionNames = {
  removeFloor: '删除楼层',
  removeVenue: '移除场所',
  restoreVenue: '恢复场所',
  retireCampus: '移除校区',
  restoreCampus: '恢复校区',
  archiveDish: '下架菜品',
  restoreDish: '恢复上架',
  deleteDish: '下架菜品',
  purgeDish: '彻底删除菜品',
  deleteWindow: '删除窗口',
  grantAdmin: '授权管理员',
  revokeAdmin: '撤销管理员',
  withdraw: '撤回发布',
  undoDish: '撤回菜品修改',
  correction: '修改资料',
  submit: '提交资料',
  submitCampus: '登记校区',
  reviewCampus: '审核校区',
  review: '处理投稿',
  role: '调整权限',
  menu: '更新菜单',
};
const statuses = {
  archived: '已移除',
  approved: '已通过',
  pending: '待审核',
  processing: '入库中',
  rejected: '已退回',
};
let selectedWindow = '',
  data = {},
  tab = 'overview',
  selected = new Map(),
  working = false;
const msg = (t) => ($('#state').textContent = t);
function rows() {
  const list =
    tab === 'admins'
      ? (data.accounts || []).filter((x) => x.role === '管理员')
      : tab === 'photos'
        ? (data.submissions || []).filter((x) => x.photo)
        : data[tab] || [];
  return list
    .filter((r) => !selectedWindow || r.windowId === selectedWindow)
    .filter((r) => scopeView.owns(r, tab))
    .filter(
      (r) =>
        $('#status').hidden ||
        !$('#status').value ||
        (['review', 'ready'].includes($('#status').value)
          ? tasks.get(r.job)?.state === $('#status').value
          : r.status === $('#status').value),
    )
    .filter((r) =>
      Object.values(r).join(' ').toLowerCase().includes($('#search').value.trim().toLowerCase()),
    );
}
const paths = [
  'M3 3h7v8H3z M14 3h7v5h-7z M3 15h7v6H3z M14 12h7v9h-7z',
  'M3 5h18v14H3z M3 13h5l2 3h4l2-3h5',
  'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M15 8h1',
  'M3 9l9-6 9 6H3z M6 12v7 M12 12v7 M18 12v7 M3 21h18',
  'M4 12v8h16v-8 M3 10l2-6h14l2 6q-2 4-6 1-3 3-6 0-4 3-6-1 M10 20v-5h4v5',
  'M3 12h18q-1 7-9 7t-9-7 M7 8l1-4 M12 8l1-4 M17 8l1-4 M9 21h6',
  'M2 9l10-5 10 5-10 5L2 9 M6 12v5q6 4 12 0v-5 M22 9v7',
  'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 20q0-6 7-6t7 6 M16 5q6 4 0 7 M18 14q4 1 4 6',
  'M12 2l8 4v6q-1 7-8 10-7-3-8-10V6z M8 12l3 3 5-6',
  'M4 6a10 10 0 1 1-1 10 M3 2v6h6 M12 7v6l4 2',
];
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg',
    s = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  p.setAttribute('d', paths[Object.keys(tabs).indexOf(name)]);
  s.setAttribute('viewBox', '0 0 24 24');
  s.append(p);
  return s;
}
function draw() {
  $('h1').textContent = tabs[tab];
  $('#assistant').hidden = !!data.scope;
  $('nav').replaceChildren();
  for (const [key, label] of Object.entries(tabs)) {
    if (data.scope && ['admins', 'accounts'].includes(key)) continue;
    const b = node('button', label);
    b.prepend(icon(key));
    if (tab === key) b.className = 'on';
    if (key === 'submissions')
      b.append(node('b', (data.submissions || []).filter((s) => s.status === 'pending').length || ''));
    b.onclick = () => {
      selectedWindow = '';
      tab = key;
      visibleCount = 80;
      selected.clear();
      $('#search').value = '';
      $('#status').value = key === 'submissions' ? 'pending' : '';

      draw();
    };
    $('nav').append(b);
  }

  $('#status').hidden = !['photos', 'submissions', 'plans'].includes(tab);
  for (const option of $('#status').options)
    if (['ready', 'review'].includes(option.value)) option.hidden = tab === 'plans';
  $('#watch').hidden = !['submissions', 'photos'].includes(tab);
  const total = rows();
  if (['windows', 'dishes'].includes(tab))
    total.sort((a, b) =>
      [a.venueName, a.floor, a.windowName, a.name]
        .join('/')
        .localeCompare([b.venueName, b.floor, b.windowName, b.name].join('/'), 'zh-CN', { numeric: true }),
    );
  const list = total.slice(0, visibleCount);
  const columns = (fields[tab] || '').split(' '),
    images = ['windows', 'dishes', 'submissions', 'photos'].includes(tab);
  const table = $('table'),
    head = node('tr');
  table.replaceChildren(head);
  $('#summary').textContent =
    '共 ' +
    total.length +
    ' 条' +
    (['photos', 'submissions'].includes(tab) ? '　可选待审的菜单和窗口照片' : '');
  $('#add').textContent = createLabels[tab] || '';
  $('#add').hidden =
    !createLabels[tab] || (!!data.scope && (tab === 'plans' || !data.permissions.includes('catalog')));
  $('#desk').hidden = tab === 'photos';
  $('#metrics').replaceChildren(
    ...[
      [
        '待审核',
        data.submissions?.filter((s) => scopeView.owns(s) && s.status === 'pending').length,
        'submissions',
      ],
      [
        '待核对草稿',
        data.submissions?.filter((r) => scopeView.owns(r) && tasks.get(r.job)?.state === 'review').length,
        'photos',
      ],
      ['营业窗口', data.windows?.filter((w) => scopeView.owns(w) && !w.archived).length, 'windows'],
      ['在售菜品', data.dishes?.filter((d) => scopeView.owns(d) && !d.archived).length, 'dishes'],
    ].map(([name, n, t]) => {
      const b = action('', () => {
        tab = t;
        selectedWindow = '';
        selected.clear();
        $('#search').value = '';
        $('#status').value = t === 'submissions' ? 'pending' : t === 'photos' ? 'review' : '';

        draw();
      });
      b.append(node('small', name), node('strong', n ?? '—'));
      return b;
    }),
  );
  $('#add').onclick = () => form(tab);
  const home = tab === 'overview',
    toggle = ['windows', 'dishes'].includes(tab);
  $('#switchView').hidden = !toggle;
  $('#overview').hidden = !home;
  $('#summary').hidden = home;
  $('.tools').hidden = home;
  if (!home) $('#overview').replaceChildren();
  if ($('#tiles').hidden) $('#tiles').replaceChildren();
  $('#tiles').hidden = !toggle || !tileMode || !list.length;
  $('section').hidden = home || !$('#tiles').hidden;
  $('#more').hidden = total.length <= list.length;
  $('#switchView').textContent = tileMode ? '列表视图' : '卡片视图';
  if (home) {
    overview();
    return;
  }
  if (!$('#tiles').hidden) {
    cards(list);
    return;
  }
  if (images) {
    const th = node('th', '照片');
    const candidates = list.filter((r) => r.job && r.status === 'pending' && !tasks.has(r.job));
    if (candidates.length) {
      const box = node('input');
      box.type = 'checkbox';
      box.title = '全选本页可识别的投稿';
      box.id = 'pickAll';
      box.checked = candidates.every((r) => selected.has(r.job));
      box.indeterminate = !!selected.size && !box.checked;
      box.onchange = () => {
        for (const r of candidates)
          if (box.checked) selected.set(r.job, r);
          else selected.delete(r.job);
        draw();
      };
      th.prepend(box);
    }
    head.append(th);
  }
  for (const key of columns) head.append(node('th', labels[key]));
  head.append(node('th', '管理'));
  for (const r of list) {
    const row = node('tr');
    if (images) {
      const cell = node('td');
      if (r.job && r.status === 'pending' && !tasks.has(r.job)) {
        const c = node('input');
        c.type = 'checkbox';
        c.checked = selected.has(r.job);
        c.onclick = (e) => e.stopPropagation();
        c.onchange = () => {
          if (c.checked) selected.set(r.job, r);
          else selected.delete(r.job);
          const all = $('#pickAll');
          if (all) {
            all.checked = selected.size === table.querySelectorAll('td input[type=checkbox]').length;
            all.indeterminate = !!selected.size && !all.checked;
          }
          count();
        };
        cell.append(c);
      }
      const img = picture(r);
      cell.append(img);
      cell.className = 'photoCell';
      row.className = 'selectable';
      row.onclick = (e) => {
        if (e.target.closest('button,input')) return;
        if (['windows', 'dishes'].includes(tab)) detail(r);
        else review(r);
      };
      row.append(cell);
    }
    for (const key of columns) {
      let v = r[key];
      if (key === 'role' && r.role === '管理员') {
        v = r.root
          ? '主管理员 · 全部校区'
          : scopeView.grants(r).map(scopeView.label).join('、') || '未分配校区';
      }
      if (key === 'kind') v = kinds[v] || v;
      if (key === 'action' && typeof v === 'string') v = actionNames[v.replace(/^desktop\./, '')] || v;
      if ((key === 'windowName' || key === 'name') && r.displayName) v = r.displayName;
      if (key === 'location') v = scopeView.label(r.campusId);
      if (key === 'date' && r.createdAt)
        v = new Date(r.createdAt).toLocaleString('zh-CN', { hour12: false });
      if (key === 'price' && v != null) v = '¥' + (v / 100).toFixed(2);
      if (key === 'archived') v = v ? '已下架' : '在架';
      if (key === 'status') v = statuses[v] || v;
      const cell = node('td', Array.isArray(v) ? v.join('、') : v || '—');
      if (key === 'status' && r.status === 'pending') cell.replaceChildren(node('em', v));
      row.append(cell);
    }
    if (tab === 'windows') {
      const n = data.dishes.filter((d) => !d.archived && d.windowId === r.id);
      const b = node('button', n.length + ' 道菜');
      b.onclick = () => {
        selectedWindow = r.id;
        tab = 'dishes';
        scopeView.jump(r.campusId);
        $('#search').value = '';
        draw();
      };
      row.lastChild.append(node('br'), b);
    }
    row.append(controls(r));
    table.append(row);
  }
  if (!list.length) {
    const tr = node('tr'),
      td = node('td');
    td.colSpan = head.childElementCount;
    td.className = 'empty-table';
    const img = node('img');
    img.src = 'inspect';
    td.append(
      img,
      node(
        'span',
        !loadedOnce
          ? '正在同步…'
          : tab === 'submissions' && $('#status').value === 'pending'
            ? '暂时没有待审核的投稿'
            : '暂无匹配记录',
      ),
    );
    tr.append(td);
    table.append(tr);
  }
  $('#more').hidden = total.length <= list.length;
  count();
}
const kinds = {
  menu: '菜单',
  venue: '场所',
  window: '窗口',
  windowPhoto: '窗口主图',
  windowEdit: '窗口更新',
  photo: '菜品照片',
  floor: '楼层',
  merchant: '商家认证',
  activity: '活动',
  correction: '更名',
  rating: '评价',
  report: '举报',
  windowChange: '窗口变迁',
};
const createLabels = {
  plans: '新增校区',
  venues: '新增场所',
  windows: '新增窗口',
  dishes: '新增菜品',
  admins: '授权管理员',
};
const action = (label, fn, cls = '') => {
  const b = node('button', label);
  b.type = 'button';
  b.className = cls;
  b.onclick = fn;
  return b;
};
const m = $('#modal'),
  loc = (r) =>
    [scopeView.label(r.campusId), r.venueName, r.floor, r.displayName || r.windowName]
      .filter(Boolean)
      .join(' · ');
let saving = false,
  loadedOnce = false;
async function request(url, body) {
  const res = await fetch(
    url,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'X-Desk': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const value = await res.json();
  if (res.status === 401 && url !== 'login') {
    data = {};
    tasks.clear();
    selected.clear();
    loadedOnce = false;
    tab = 'overview';
    draw();
    $('#login').hidden = false;
    if (m.open) m.close();
    if ($('#zoom').open) $('#zoom').close();
  }
  if (!res.ok) throw Error(value.error || '请求失败');
  return value;
}
$('#login form').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('#login button');
  b.disabled = true;
  $('#alert').textContent = '';
  try {
    await request('login', { user: $('#username').value, password: $('#password').value });
    $('#password').value = '';
    $('#login').hidden = true;
    $('#alert').textContent = '';
    await sync(true);
  } catch (e) {
    $('#alert').textContent = e.message;
  } finally {
    b.disabled = false;
    $('#password').value = '';
  }
};
$('#logout').onclick = async () => {
  if (!confirm('退出后本页未保存的菜单将清空，确认退出？')) return;
  try {
    await request('logout', {});
  } finally {
    location.reload();
  }
};
function openPanel(title, info = '') {
  if (saving) throw Error('正在保存');
  m.classList.remove('drawer');
  const fields = node('div'),
    error = node('div'),
    foot = node('footer');
  error.className = 'warn';
  foot.append(action('取消', () => m.close()));
  m.replaceChildren(node('h2', title), node('p', info), fields, error, foot);
  if (!m.open) m.showModal();
  m.scrollTop = 0;
  function field(label, init = '', type = 'input') {
    const wrap = node('label', label),
      el = node(Array.isArray(type) ? 'select' : type);
    if (Array.isArray(type)) for (const x of type) el.add(new Option(...(Array.isArray(x) ? x : [x, x])));
    el.value = init;
    wrap.append(el);
    fields.append(wrap);
    return el;
  }
  function button(label, fn, cls = 'accent') {
    const b = action(
      label,
      async () => {
        if (saving) return;
        error.textContent = '';
        try {
          await fn();
        } catch (e) {
          error.textContent = e.message;
          error.scrollIntoView({ block: 'nearest' });
        }
      },
      cls,
    );
    foot.append(b);
    return b;
  }
  return { field, button, fields, error };
}
function need(el) {
  if (!el.value.trim()) {
    el.focus();
    throw Error('请填写或选择完整信息');
  }
  return el.value.trim();
}
function windowSelect(el, selectedId) {
  el.replaceChildren(
    new Option('选择入库窗口', ''),
    ...data.windows
      .filter((w) => scopeView.owns(w) && !w.archived)
      .sort((a, b) => loc(a).localeCompare(loc(b), 'zh-CN', { numeric: true }))
      .map((w) => new Option(loc(w), w.id)),
  );
  el.value = selectedId || '';
}
async function commit(cmd, done) {
  if (saving) return;
  saving = true;
  const old = m.oncancel;
  m.oncancel = (e) => e.preventDefault();
  const foot = m.querySelector('footer'),
    buttons = Array.from(m.querySelectorAll('button'));
  for (const b of buttons) b.disabled = true;
  const tip = node('small', '云端处理中…');
  foot.prepend(tip);
  try {
    const value = await request('write', { ...cmd, confirmed: true });
    m.close();
    const pending = ['processing', 'pending'].includes(value.status);
    if (!pending && done) await done(value);
    const text = pending
      ? '已保存，请在审核收件箱查看「' + statuses[value.status] + '」'
      : cmd.op === 'role'
        ? '权限已更新'
        : cmd.op === 'deleteWindow'
          ? '已删除窗口及 ' + value.deletedDishes + ' 道菜'
          : '已保存到云端';
    msg(text);
    await sync(true, text);
    if (value.credentials) {
      saving = false;
      const p = openPanel('登录信息 · 仅显示一次', '将以下信息私下交给管理员。重置密码会使旧密码失效。');
      for (const s of [value.credentials.user, value.credentials.password]) {
        const el = node('p', s);
        el.className = 'secret';
        p.fields.append(el);
      }
      m.addEventListener('close', () => m.replaceChildren(), { once: true });
    }
  } finally {
    saving = false;
    m.oncancel = old;
    tip.remove();
    for (const b of buttons) b.disabled = false;
  }
}
async function sync(force, notice = '') {
  $('#sync').disabled = true;
  msg(notice ? notice + '，正在刷新…' : '正在同步校园资料…');
  try {
    data = await request(force ? 'refresh' : 'data');
    scopeView.init(data.plans);
    if (data.scope && ['accounts', 'admins'].includes(tab)) tab = 'submissions';
    loadedOnce = true;
    await refreshTasks();
    selected.clear();

    $('#updated').textContent = '同步于 ' + new Date().toLocaleTimeString() + '　·　正式环境';
    if (typeof syncAgentButton === 'function') syncAgentButton().catch(() => {});
    msg(notice);
    draw();
  } catch (e) {
    msg(notice + ' 数据同步失败，请检查登录状态和网络。' + e.message);
  } finally {
    $('#sync').disabled = false;
  }
}
function listMenu(input) {
  const lines = input
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (!lines.length || lines.length > 300) throw Error('请填写 1–300 道菜');
  return lines.map((line, i) => {
    const parts = line.trim().match(/^(.+?)\s+[¥￥]?(\d{1,5}(?:\.\d{1,2})?)元?$/);
    if (!parts || parts[1].length > 40) throw Error('第 ' + (i + 1) + ' 行请核对菜名和价格，用空格隔开');
    return { name: parts[1], price: parts[2] };
  });
}
function format(rows) {
  return rows.map((r) => r.name + ' ' + (r.price ?? '')).join('\n');
}
function previewMenu(w, rows, done) {
  if (!w) throw Error('请选择入库窗口');
  const exists = data.dishes.filter((d) => d.windowId === w.id);
  const norm = (x) => x.normalize('NFKC').toLowerCase().replace(/\s/g, '');
  const seen = new Set(),
    updates = [];
  const check = rows.map((r) => {
    const id = norm(r.name);
    if (seen.has(id)) throw Error('重复菜名，请合并：' + r.name);
    seen.add(id);
    const old = exists.find((d) => (r.dishId ? d.id === r.dishId : norm(d.name) === id));
    if (old?.archived) throw Error(r.name + ' 已下架，请先恢复');
    if (old && old.price === Math.round(Number(r.price) * 100) && old.name === r.name)
      return '不变　' + r.name + '　¥' + r.price;
    if (old) Object.assign(r, { dishId: old.id, version: old.version || 0 });
    updates.push(r);
    return (
      (old
        ? '修改　' + old.name + ' ' + (old.price === null ? '未定价' : '¥' + old.price / 100) + ' → '
        : '新增　') +
      r.name +
      '　¥' +
      r.price
    );
  });
  const p = openPanel('核对菜单 · ' + updates.length + ' 项变动', loc(w));
  const box = node('p', check.join('\n'));
  box.className = 'check';
  p.fields.append(box);
  if (updates.length)
    p.button('确认发布', () =>
      commit({ op: 'submit', kind: 'menu', campusId: w.campusId, windowId: w.id, rows: updates }, done),
    );
  else p.fields.append(node('p', '与现有菜单一致，无需写入'));
}
function form(type, r) {
  const hint = type === 'role' ? '可指定多个校区。修改授权后立即生效。' : r ? loc(r) : '';
  const panel = openPanel(
    createLabels[type] ||
      {
        role: '管理员权限',
        dish: '编辑菜品',
        floor: '新增楼层',
        rename: '修改展示名称',
        activity: '发布活动',
      }[type],
    hint,
  );
  const { field, button } = panel;
  const base = {
    op: 'submit',
    campusId: r?.campusId,
    venueId: r?.venueId || r?.id,
    windowId: r?.id,
    floor: r?.floor || r?.floors?.[0],
  };
  if (type === 'role' || type === 'admins') {
    permissionPanel(panel, r, data, scopeView, commit);
  } else if (type === 'plans') {
    const school = field('学校全名'),
      name = field('校区'),
      city = field('城市'),
      source = field('学校公开来源');
    button('确认发布', () =>
      commit({
        op: 'submitCampus',
        school: need(school),
        name: need(name),
        city: need(city),
        source: need(source),
      }),
    );
  } else if (['dishes', 'dish'].includes(type)) {
    const t = field('窗口', '', 'select');
    windowSelect(t, r?.windowId || selectedWindow);
    t.disabled = !!r;
    const name = field('菜名', r?.name),
      price = field('单价（元）', r?.price != null ? r.price / 100 : '');
    button('核对菜品', () =>
      previewMenu(
        data.windows.find((w) => w.id === need(t)),
        listMenu(need(name) + ' ' + need(price)).map((x) => ({ ...x, dishId: r?.id })),
      ),
    );
  } else if (type === 'rename') {
    const label = field('名称', r.displayName || r.windowName || r.name);
    button('保存更名', () =>
      commit({ ...base, kind: 'correction', field: r.windowName ? 'window' : 'venue', label: need(label) }),
    );
  } else if (type === 'activity') {
    const title = field('标题'),
      body = field('活动内容', '', 'textarea');
    button('发布 7 天', () =>
      commit({ ...base, kind: 'activity', activityTitle: need(title), activityBody: need(body) }),
    );
  } else {
    const floors = ['一楼', '二楼', '三楼', '四楼', '五楼', '地下一楼', '室外'];
    if (type === 'windows') {
      const venues = data.venues.filter(
        (v) => scopeView.owns(v) && !v.archived && ['食堂', '小吃街'].includes(v.kind),
      );
      const venue = field('场所', r?.id || '', [
        ['选择场所', ''],
        ...venues.map((v) => [loc({ ...v, venueName: v.displayName || v.name }), v.id]),
      ]);
      const floor = field('楼层', '', 'select'),
        number = field('窗口号', '', [
          ['无编号', ''],
          ...Array.from({ length: 100 }, (_, i) => [String(i + 1), String(i + 1)]),
        ]),
        name = field('窗口名称');
      venue.onchange = () =>
        floor.replaceChildren(
          ...(venues.find((v) => v.id === venue.value)?.floors || []).map((x) => new Option(x, x)),
        );
      venue.onchange();
      button('确认发布', () =>
        commit({
          ...base,
          kind: 'window',
          campusId: venues.find((v) => v.id === need(venue)).campusId,
          venueId: venue.value,
          floor: need(floor),
          windowName: (number.value ? number.value + '号窗口 ' : '') + need(name),
        }),
      );
    } else if (type === 'floor') {
      const f = field(
        '新楼层',
        '',
        floors.filter((x) => !r.floors.includes(x)),
      );
      f.selectedIndex = 0;
      button('确认发布', () => commit({ ...base, kind: 'floor', floor: need(f) }));
    } else {
      const campus = field('学校 · 校区', $('#campus').value, [
        ['选择校区', ''],
        ...scopeView.eligible().map((x) => [x.school + ' · ' + x.name, x.id]),
      ]);
      const venueName = field('场所名称'),
        venueKind = field('类型', '食堂', ['食堂', '小吃街', '水果店', '理发店', '便利店', '其他生活服务']),
        floor = field('首个楼层', '一楼', floors);
      venueKind.onchange = () => {
        floor.value = venueKind.value === '食堂' ? '一楼' : '室外';
        floor.disabled = !['食堂', '小吃街'].includes(venueKind.value);
      };
      button('确认发布', () =>
        commit({
          ...base,
          kind: 'venue',
          campusId: need(campus),
          venueName: need(venueName),
          venueKind: venueKind.value,
          floor: need(floor),
        }),
      );
    }
  }
}

function review(r, draft, done) {
  const plan = !!r.school,
    active = ['pending', 'processing'].includes(r.status);
  const p = openPanel(
    (plan ? '校区' : kinds[r.kind] || '投稿') + ' · ' + statuses[r.status],
    (plan ? [r.school, r.name, r.city, r.source].join(' · ') : loc(r)) +
      '\n' +
      (r.author || '') +
      '　' +
      (r.title || ''),
  );
  const details = [
    r.destination,
    r.correction?.label,
    r.activityBody,
    r.comment,
    r.score ? '评分 ' + r.score : '',
    r.remark,
    r.note,
    r.deletedIds?.length
      ? '申请下架：' + r.deletedIds.map((id) => data.dishes.find((d) => d.id === id)?.name || id).join('、')
      : '',
  ].filter(Boolean);
  if (details.length) p.fields.append(node('p', details.join('\n')));
  const photos = [r.photo, r.cover].filter(Boolean);
  for (const ref of photos) {
    const img = node('img');
    img.src = 'picture/' + ref;
    img.alt = '原图加载中，加载失败请重试';
    img.onclick = () => zoom(ref);
    p.fields.append(img);
  }
  const menu = r.kind === 'menu',
    editable = menu && r.status === 'pending' && !r.rows?.some((x) => x.dishId);
  const rows = r.rows?.map((d) => ({ name: d.name, price: d.price == null ? '' : d.price / 100 })) || [];
  let el;
  if (editable) el = p.field('核对菜单，每行填写菜名和价格', draft ?? format(rows), 'textarea');
  else if (rows.length) p.fields.append(node('p', format(rows)));
  if (!active) return;
  if (r.kind === 'merchant') {
    p.fields.append(node('p', '认证材料仅限小程序审核。'));
    return;
  }
  const note = r.status === 'pending' ? p.field('退回原因') : { value: '' };
  const payload = {
    op: plan ? 'reviewCampus' : 'review',
    campusId: r.campusId,
    id: r.id,
    revision: r.revision || 0,
    version: r.version,
    status: r.status,
  };
  if (r.status === 'pending')
    p.button('退回', () => commit({ ...payload, verdict: 'rejected', note: need(note) }), 'danger');
  if (menu && r.status === 'pending' && r.rows?.some((x) => x.dishId))
    p.fields.append(node('p', '含改价或更名，按投稿明细审核。'));
  const approve = p.button(
    r.status === 'processing'
      ? '继续入库'
      : r.kind === 'report'
        ? '通过并隐藏被举报内容'
        : '核对通过并发布',
    () => {
      if (photos.length && [...p.fields.querySelectorAll('img')].some((img) => !img.naturalWidth))
        throw Error('请等待照片加载完成');
      const edits = el && (el.value.trim() || !r.deletedIds?.length) ? listMenu(el.value) : undefined;
      return commit({ ...payload, verdict: 'approved', rows: edits }, done);
    },
  );
  if (r.kind === 'report' && !r.comment) approve.disabled = true;
}
function controls(r) {
  const td = node('td'),
    btn = (title, f, cls) => td.append(action(title, f, cls));
  if (data.scope && !data.permissions.includes('catalog') && !['submissions', 'photos'].includes(tab))
    return td;
  if (tab === 'revisions') {
    if (r.next && r.dishId && !r.undone)
      btn('撤回', () =>
        danger(
          { ...r, name: r.next.name },
          'undoDish',
          '撤回修改',
          r.old ? '恢复为 ' + r.old.name + ' · ¥' + r.old.price / 100 : '撤回新增后该菜品会下架',
        ),
      );
    else if (r.undone) td.textContent = '已撤回';
  } else if (tab === 'accounts' || tab === 'admins') {
    if (r.root) td.textContent = '主管理员';
    else btn(r.desktopAdmin ? '调整权限' : '授权管理员', () => form('role', r));
  } else if (['submissions', 'photos'].includes(tab) || (tab === 'plans' && r.version)) {
    agentActions(r, td);
    if (tab === 'plans' && data.scope) return td;
    if (tab === 'plans' && ['approved', 'archived'].includes(r.status))
      btn(r.status === 'approved' ? '移除' : '恢复', () =>
        danger(
          r,
          r.status === 'approved' ? 'retireCampus' : 'restoreCampus',
          r.status === 'approved' ? '移除校区' : '恢复校区',
          r.school,
        ),
      );
    if (r.status === 'approved' && ['activity', 'photo', 'windowPhoto', 'windowEdit'].includes(r.kind))
      btn('撤回', () => danger(r, 'withdraw', '撤回发布', loc(r)));
    btn(r.status === 'pending' ? '审核' : r.status === 'processing' ? '继续入库' : '详情', () => review(r));
  } else if (tab === 'venues') {
    if (r.archived) {
      btn('恢复场所', () => danger(r, 'restoreVenue', '恢复场所', r.name));
      return td;
    }
    btn('更名', () => form('rename', r));
    if (['食堂', '小吃街'].includes(r.kind)) {
      btn('楼层管理', () => manageFloor(r));
      btn('移除', () => danger(r, 'removeVenue', '移除场所', r.name), 'danger');
      btn('加楼层', () => form('floor', r));
      btn('加窗口', () => form('windows', r));
    }
  } else if (tab === 'windows') {
    if (!r.archived) {
      if (['食堂', '小吃街'].includes(r.venueKind)) btn('更名', () => form('rename', r));
      btn('发活动', () => form('activity', r));
    }
    if (!data.scope && ['食堂', '小吃街'].includes(r.venueKind))
      btn(
        '删除',
        () => {
          const name = r.displayName || r.windowName;
          const p = openPanel(
            '永久删除窗口',
            loc(r) +
              '\n同时删除全部 ' +
              data.dishes.filter((d) => d.windowId === r.id).length +
              ' 道菜，无法撤销。',
          );
          const check = p.field('输入「' + name + '」确认');
          p.button(
            '永久删除',
            () => {
              if (need(check) !== name) throw Error('名称不一致');
              return commit({ op: 'deleteWindow', id: r.id, confirmName: name, campusId: r.campusId });
            },
            'danger',
          );
        },
        'danger',
      );
  } else if (tab === 'dishes') {
    if (r.archived)
      btn(
        '彻底删除',
        () => danger(r, 'purgeDish', '彻底删除', loc(r), { version: r.version || 0 }),
        'danger',
      );
    if (!r.archived) btn('编辑', () => form('dish', r));
    const title = r.archived ? '恢复上架' : '下架';
    btn(title, () => {
      const p = openPanel(title + ' · ' + r.name, loc(r));
      p.button(
        '确认' + title,
        () =>
          commit({
            op: r.archived ? 'restoreDish' : 'deleteDish',
            id: r.id,
            campusId: r.campusId,
            confirmName: r.name,
            version: r.version || 0,
            windowId: r.windowId,
          }),
        r.archived ? 'accent' : 'danger',
      );
    });
  }
  return td;
}

let tasks = new Map();
function count() {
  $('#run').textContent = '交给 AI · ' + selected.size;
  $('#run').disabled = !selected.size || working;
  $('#run').hidden = !['photos', 'submissions'].includes(tab);
}
async function refreshTasks() {
  const list = await request('tasks');
  const next = new Map(list.map((x) => [x.id, x]));
  const changed = JSON.stringify([...tasks]) !== JSON.stringify([...next]);
  tasks = next;
  if (changed) draw();
}
function zoom(ref) {
  const v = $('#zoom');
  v.querySelector('img').src = 'picture/' + ref;
  v.showModal();
  v.onclick = () => v.close();
}
function picture(row) {
  const img = node('img');
  img.className = 'thumb';
  img.loading = 'lazy';
  img.alt = row.photo ? '查看照片' : '暂无照片';
  img.src = row.photo ? 'picture/' + row.photo : 'chef';
  img.onerror = () => {
    img.onerror = null;
    img.src = 'inspect';
  };
  return img;
}
function detail(row) {
  const w = row.windowId ? data.windows.find((x) => x.id === row.windowId) : row;
  if (!w) return msg('找不到对应窗口，请刷新');
  const p = openPanel(row.windowId ? row.name : w.displayName || w.windowName, loc(w));
  m.classList.add('drawer');
  if (row.photo) {
    const img = picture(row);
    img.className = 'hero';
    img.onclick = () => zoom(row.photo);
    p.fields.append(img);
  }
  if (row.windowId) {
    p.fields.append(
      node(
        'h3',
        (row.price == null ? '待定价' : '¥ ' + row.price / 100) + (row.archived ? '  ·  已下架' : ''),
      ),
    );
    p.button('所属窗口', () => detail(w), '');
    if (!row.archived && (!data.scope || data.permissions.includes('catalog')))
      p.button('编辑菜品', () => form('dish', row));
    return;
  }
  const food = data.dishes.filter((x) => x.windowId === w.id);
  p.fields.append(
    node(
      'h3',
      '在售 ' +
        food.filter((x) => !x.archived).length +
        ' 道 · 下架 ' +
        food.filter((x) => x.archived).length +
        ' 道',
    ),
  );
  for (const d of food) {
    const b = action('', () => detail(d), 'dishline');
    b.append(
      picture(d),
      node('span', d.name),
      node('span', d.archived ? '已下架' : d.price == null ? '待定价' : '¥ ' + d.price / 100),
    );
    p.fields.append(b);
  }
  if (!w.archived && (!data.scope || data.permissions.includes('catalog')))
    p.button('新增菜品', () => form('dishes', { windowId: w.id }));
}
function danger(r, op, title, info, extra = {}) {
  const name = r.displayName || r.name || r.title || '';
  const p = openPanel(title, info);
  const key = p.field('输入「' + name + '」确认');
  p.button(
    '确认' + title,
    () => {
      if (need(key) !== name) throw Error('名称不一致');
      return commit({ op, id: r.id, campusId: r.campusId || r.id, confirmName: name, ...extra });
    },
    'danger',
  );
}
function manageFloor(r) {
  const p = openPanel('管理楼层', r.displayName || r.name);
  const f = p.field(
    '楼层',
    r.floors[0],
    r.floors.map((x) => [r.floorLabels?.[x] || x, x]),
  );
  const label = p.field('展示名称', r.floorLabels?.[f.value] || f.value);
  f.onchange = () => {
    label.value = r.floorLabels?.[f.value] || f.value;
  };
  if (r.floors.length > 1)
    p.button(
      '删除楼层',
      () => danger(r, 'removeFloor', '删除楼层', r.name + ' · ' + f.value, { floor: f.value }),
      'danger',
    );
  p.button('保存名称', () =>
    commit({
      op: 'submit',
      kind: 'correction',
      field: 'floor',
      campusId: r.campusId,
      venueId: r.id,
      floor: f.value,
      label: need(label),
    }),
  );
}
function agentActions(r, td) {
  if (!r.job) return;
  const task = tasks.get(r.job);
  if (!task) return;
  if (task.state === 'review')
    td.append(
      action(
        '核对草稿',
        async () => {
          try {
            const { rows } = await request('task', { id: r.job, op: 'draft' });
            const done = () => request('task', { id: r.job, op: 'cancel' }).catch(() => {});
            if (r.status === 'pending' && r.kind === 'menu') return review(r, format(rows), done);
            const w = data.windows.find((x) => x.id === r.publishedWindow && x.campusId === r.campusId);
            const p = openPanel('核对菜单', loc(r));
            const img = picture(r);
            img.className = 'hero';
            img.onclick = () => zoom(r.photo);
            p.fields.append(img);
            const el = p.field('菜名与单价', format(rows), 'textarea');
            if (w) p.button('查看变动', () => previewMenu(w, listMenu(need(el)), done));
            else if (r.status === 'pending')
              p.button('审核窗口并发布菜单', () =>
                commit({ op: 'publishWindowMenu', id: r.job, rows: listMenu(need(el)) }),
              );
            else p.fields.append(node('p', '未匹配到已发布的窗口，请刷新后核实。'));
          } catch (e) {
            msg(e.message);
          }
        },
        'accent',
      ),
    );
  else td.append(node('small', ' 等待 AI 读取 '));
  td.append(
    action('取消任务', async () => {
      if (!confirm('删除本机任务和草稿？云端投稿会保留。')) return;
      try {
        await request('task', { id: r.job, op: 'cancel' });
        await refreshTasks();
      } catch (e) {
        msg(e.message);
      }
    }),
  );
}
$('#run').onclick = async () => {
  if (
    !selected.size ||
    working ||
    !confirm(
      '将选中的 ' +
        selected.size +
        ' 张照片交给本机已连接的 AI 工具？工具可以读取原图并提交草稿，发布仍需你确认。',
    )
  )
    return;
  working = true;
  count();
  let n = 0;
  try {
    await Promise.all(
      [...selected.values()].map(async (r) => {
        try {
          await request('task', { id: r.job, op: 'queue' });
          n++;
        } catch {}
      }),
    );
    msg('已创建 ' + n + ' 个任务，失败 ' + (selected.size - n) + ' 个。请在已连接的 AI 中运行菜单识别。');
    selected.clear();
    await refreshTasks();
  } catch (e) {
    msg(e.message);
  } finally {
    working = false;
    draw();
  }
};
setInterval(() => {
  if (loadedOnce && $('#login').hidden && !m.open && !saving && !working && !document.hidden && tasks.size)
    refreshTasks().catch(() => {});
}, 6000);
const watch = $('#watch');
watch.onclick = () => {
  const enabled = watch.getAttribute('aria-pressed') !== 'true';
  watch.setAttribute('aria-pressed', String(enabled));
  watch.textContent = enabled ? '自动收件中 · 3 分钟' : '自动收件';
};
setInterval(async () => {
  const watching = watch.getAttribute('aria-pressed') === 'true';
  const agentActive = $('#agentToggle')?.getAttribute('aria-pressed') === 'true';
  if (
    (!watching && !agentActive) ||
    !loadedOnce ||
    !$('#login').hidden ||
    !['photos', 'submissions'].includes(tab) ||
    m.open ||
    $('#zoom').open ||
    saving ||
    working ||
    document.hidden ||
    selected.size ||
    $('#sync').disabled ||
    document.activeElement === $('#search')
  )
    return;
  const known = new Set(data.submissions.map((s) => s.id));
  await sync(true);
  const arrived = data.submissions.filter((s) => s.status === 'pending' && !known.has(s.id)).length;
  if (arrived) msg('收到 ' + arrived + ' 条新投稿');
}, 120000);
function paintAgentButton(state) {
  const btn = $('#agentToggle');
  if (!btn) return;
  const on = state?.mode === 'agent';
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? 'Agent 运行中' : '启用 Agent';
}
async function syncAgentButton() {
  try {
    paintAgentButton(await request('assistant'));
  } catch {}
}
$('#agentToggle').onclick = async () => {
  try {
    const cur = await request('assistant');
    if (cur.mode === 'agent') {
      const next = await request('assistant', { mode: 'off' });
      paintAgentButton(next);
      msg('已停用常驻 Agent');
      return;
    }
    const campus = $('#campus').value || 'all';
    const next = await request('assistant', { mode: 'agent', id: campus });
    paintAgentButton(next);
    msg('Agent 已长期启用（' + next.campus + '），全套工具已开放');
  } catch (e) {
    msg(e.message);
  }
};
$('#assistant').onclick = workspace;
$('#sync').onclick = () => sync(true);
let visibleCount = 80,
  tileMode = false;
$('#switchView').onclick = () => {
  tileMode = !tileMode;
  draw();
};
const resetList = () => {
  selectedWindow = '';
  selected.clear();
  visibleCount = 80;
  draw();
};
scopeView.bind(resetList);
$('#more').onclick = () => {
  visibleCount += 80;
  draw();
};
for (const k of ['status', 'search'])
  $('#' + k).oninput = () => {
    selectedWindow = '';
    selected.clear();
    draw();
  };
$('#desk').onclick = () => {
  tab = 'photos';
  selected.clear();
  selectedWindow = '';
  $('#search').value = '';
  $('#status').value = '';

  draw();
};
draw();
request('session')
  .then(() => {
    $('#login').hidden = true;
    sync(false);
  })
  .catch(() => $('#username').focus());
