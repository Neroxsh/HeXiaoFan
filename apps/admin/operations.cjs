'use strict';
const { randomUUID } = require('node:crypto');
const tools = [],
  handlers = new Map();
const str = { type: 'string', minLength: 1, maxLength: 180 },
  num = { type: 'number', minimum: 0, maximum: 99999.99 };
const page = {
  q: str,
  offset: { type: 'integer', minimum: 0 },
  limit: { type: 'integer', minimum: 1, maximum: 100 },
};
function define(name, description, properties, required, handler) {
  tools.push({
    name,
    description,
    inputSchema: { type: 'object', properties, required, additionalProperties: false },
  });
  handlers.set(name, handler);
}
const norm = (x) =>
  String(x || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s/g, '')
    .toLowerCase();
const group = (list, key) => {
  const map = new Map();
  for (const item of list) {
    let k = key(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
};
function many(name, label, f) {
  define(name, label + '，可用 q 搜索，按 offset 与 limit 分页', page, [], (d, a) => {
    const list = f(d).filter((x) => !a.q || norm(Object.values(x).join(' ')).includes(norm(a.q)));
    const start = a.offset || 0;
    return { total: list.length, items: list.slice(start, start + (a.limit || 30)) };
  });
}
const labels = {
  venues: '场所',
  windows: '窗口',
  dishes: '菜品',
  submissions: '投稿',
  revisions: '变动记录',
};
function find(d, k, id) {
  const row = d[k].find((r) => r.id === id);
  if (!row) throw Error('未找到当前校区内的记录');
  return row;
}
for (const [key, label] of Object.entries(labels)) {
  many(key + '_list', '查询' + label, (d) => d[key]);
  define(key + '_get', '按 id 查看' + label, { id: str }, ['id'], (d, a) => find(d, key, a.id));
}
const byWindow = (d) =>
  group(
    d.dishes.filter((r) => !r.archived),
    (r) => r.windowId,
  );
const byVenue = (d) =>
  group(
    d.windows.filter((r) => !r.archived),
    (r) => r.venueId,
  );
const pending = (d) => d.submissions.filter((s) => s.status === 'pending');
const active = (d) => d.dishes.filter((s) => !s.archived);
const count = (list, key) => Array.from(group(list, key), ([name, rows]) => ({ name, count: rows.length }));
const inspections = [
  [
    'floor_list',
    '楼层和窗口数',
    (d) =>
      d.venues.flatMap((v) =>
        (v.floors || []).map((f) => ({
          venue: v.name,
          id: v.id,
          floor: f,
          windows: d.windows.filter((w) => w.venueId === v.id && w.floor === f && !w.archived).length,
        })),
      ),
  ],
  [
    'empty_venues',
    '没有营业窗口的场所',
    (d) => {
      const m = byVenue(d);
      return d.venues.filter((v) => !v.archived && !m.has(v.id));
    },
  ],
  ['archived_venues', '已移除场所', (d) => d.venues.filter((v) => v.archived)],
  [
    'empty_menus',
    '菜单为空的窗口',
    (d) => {
      const m = byWindow(d);
      return d.windows.filter((w) => !w.archived && !m.has(w.id));
    },
  ],
  ['windows_missing_cover', '缺主图窗口', (d) => d.windows.filter((w) => !w.archived && !w.hasImage)],
  ['dishes_missing_cover', '缺主图菜品', (d) => active(d).filter((x) => !x.hasImage)],
  ['dishes_without_price', '价格缺失或为零的菜品', (d) => active(d).filter((x) => !x.price)],
  ['archived_dishes', '已下架菜品', (d) => d.dishes.filter((x) => x.archived)],
  [
    'unlinked_dishes',
    '未匹配到营业窗口的菜品',
    (d) => {
      const ids = new Set(d.windows.filter((w) => !w.archived).map((w) => w.id));
      return active(d).filter((x) => !ids.has(x.windowId));
    },
  ],
  [
    'duplicate_dishes',
    '窗口内疑似重复菜品',
    (d) =>
      [...group(active(d), (x) => x.windowId + '/' + norm(x.name)).values()]
        .filter((x) => x.length > 1)
        .flat(),
  ],
  [
    'duplicate_windows',
    '同楼层同名窗口',
    (d) =>
      [...group(d.windows, (x) => x.venueId + x.floor + norm(x.displayName || x.windowName)).values()]
        .filter((x) => x.length > 1)
        .flat(),
  ],
  [
    'dish_prices',
    '同名菜品最低价与最高价（元）',
    (d) =>
      [
        ...group(
          active(d).filter((r) => r.price != null),
          (r) => norm(r.name),
        ).values(),
      ].map((rows) => ({
        name: rows[0].name,
        count: rows.length,
        min: Math.min(...rows.map((x) => x.price)),
        max: Math.max(...rows.map((x) => x.price)),
      })),
  ],
  [
    'window_summary',
    '各窗口在售菜品数',
    (d) => {
      const m = byWindow(d);
      return d.windows.map((w) => ({ id: w.id, name: w.windowName, count: m.get(w.id)?.length || 0 }));
    },
  ],
  ['submission_summary', '按状态汇总投稿', (d) => count(d.submissions, (s) => s.status)],
  ['pending_by_type', '按类型汇总待审稿件', (d) => count(pending(d), (s) => s.kind)],
  ['pending_list', '待审核列表', pending],
  ['pending_menus', '待核对的菜单', (d) => pending(d).filter((x) => x.kind === 'menu')],
  ['pending_windows', '新窗口申请', (d) => pending(d).filter((x) => x.kind === 'window')],
  ['pending_reports', '待处理举报', (d) => pending(d).filter((x) => x.kind === 'report')],
  ['waiting_photos', '可申请交给助手的纯照片投稿', (d) => pending(d).filter((x) => x.eligible)],
  ['processing_list', '待继续入库投稿', (d) => d.submissions.filter((x) => x.status === 'processing')],
  ['approved_list', '已通过投稿', (d) => d.submissions.filter((x) => x.status === 'approved')],
  ['rejected_list', '已退回投稿', (d) => d.submissions.filter((x) => x.status === 'rejected')],
  [
    'stale_reviews',
    '超过 24 小时未处理的投稿',
    (d) => pending(d).filter((x) => Date.now() - x.createdAt > 86400000),
  ],
  [
    'undo_candidates',
    '可检查是否仍能撤回的菜品变动',
    (d) => d.revisions.filter((x) => x.dishId && !x.undone),
  ],
  [
    'daily_submissions',
    '按北京时间日期汇总投稿',
    (d) =>
      count(
        d.submissions.filter((x) => x.createdAt),
        (x) => new Date(x.createdAt + 28800000).toISOString().slice(0, 10),
      ),
  ],
  ['operations_summary', '按类型统计操作记录', (d) => count(d.revisions, (r) => r.action)],
];
for (const args of inspections) many(...args);
define('campus_summary', '当前授权的校区、在售、待审和缺图概况', {}, [], (d) => ({
  campus: d.campus,
  dishes: active(d).length,
  windows: d.windows.filter((w) => !w.archived).length,
  pending: pending(d).length,
  missingPhotos: active(d).filter((x) => !x.hasImage).length,
}));
define('window_menu', '按窗口 id 读取在售菜单，价格单位元', { id: str }, ['id'], (d, a) => ({
  window: find(d, 'windows', a.id),
  dishes: byWindow(d).get(a.id) || [],
}));
define('venue_windows', '按场所 id 列出营业窗口', { id: str }, ['id'], (d, a) => ({
  venue: find(d, 'venues', a.id),
  windows: byVenue(d).get(a.id) || [],
}));
define(
  'window_slots',
  '按场所 id 和楼层检查 1–100 号窗口的占用情况',
  { id: str, floor: str },
  ['id', 'floor'],
  (d, a) => {
    const venue = find(d, 'venues', a.id);
    if (!venue.floors?.includes(a.floor)) throw Error('楼层不存在');
    const used = (byVenue(d).get(a.id) || [])
      .filter((w) => w.floor === a.floor)
      .map((w) => Number(w.windowName.match(/^\s*(\d+)/)?.[1]))
      .filter(Boolean);
    return {
      used,
      available: Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => !used.includes(n)),
    };
  },
);
function proposal(name, title, table, props, build) {
  const input = { id: str, ...props };
  define(
    'propose_' + name,
    '提交' + title + '建议，等待管理台确认，金额用元',
    input,
    Object.keys(input),
    (d, a) => {
      const r = find(d, table, a.id);
      const change = build(r, a);
      return {
        proposal: {
          id: randomUUID(),
          title,
          target: [d.campus, r.venueName, r.floor, r.displayName || r.windowName, r.name || r.title]
            .filter(Boolean)
            .join(' · '),
          command: { campusId: r.campusId, ...change },
        },
      };
    },
  );
}
const menu = (windowId, rows) => ({ op: 'submit', kind: 'menu', windowId, rows });
for (const [name, label, fields] of [
  ['price', '调价', { price: num }],
  ['dish_name', '菜品更名', { name: str }],
]) {
  proposal(name, label, 'dishes', fields, (r, a) =>
    menu(r.windowId, [
      { dishId: r.id, name: a.name || r.name, price: String(a.price ?? r.price), version: r.version || 0 },
    ]),
  );
}
proposal('add_dish', '添加菜品', 'windows', { name: str, price: num }, (r, a) =>
  menu(r.id, [{ name: a.name, price: String(a.price) }]),
);
for (const [name, title, op] of [
  ['archive_dish', '下架菜品', 'deleteDish'],
  ['restore_dish', '恢复菜品', 'restoreDish'],
])
  proposal(name, title, 'dishes', {}, (r) => ({
    op,
    id: r.id,
    version: r.version || 0,
    windowId: r.windowId,
    confirmName: r.name,
  }));
for (const [field, table, label] of [
  ['window', 'windows', '窗口'],
  ['venue', 'venues', '场所'],
  ['floor', 'venues', '楼层'],
])
  proposal(
    field + '_name',
    label + '更名',
    table,
    field === 'floor' ? { name: str, floor: str } : { name: str },
    (r, a) => ({
      op: 'submit',
      kind: 'correction',
      field,
      venueId: r.venueId || r.id,
      windowId: r.id,
      floor: a.floor || r.floor,
      label: a.name,
    }),
  );
proposal('add_floor', '新增楼层', 'venues', { floor: str }, (r, a) => ({
  op: 'submit',
  kind: 'floor',
  venueId: r.id,
  floor: a.floor,
}));
proposal('add_window', '新增窗口', 'venues', { name: str, floor: str }, (r, a) => ({
  op: 'submit',
  kind: 'window',
  venueId: r.id,
  windowName: a.name,
  floor: a.floor,
}));
proposal('activity', '发布窗口活动', 'windows', { title: str, body: str }, (r, a) => ({
  op: 'submit',
  kind: 'activity',
  windowId: r.id,
  activityTitle: a.title,
  activityBody: a.body,
}));
proposal('reject', '退回投稿', 'submissions', { note: str }, (r, a) => ({
  op: 'review',
  id: r.id,
  status: r.status,
  revision: r.revision || 0,
  verdict: 'rejected',
  note: a.note,
}));
proposal('review', '人工审核', 'submissions', {}, (r) => ({ op: 'inspect', id: r.id }));
proposal('queue', '加入图片识别队列', 'submissions', {}, (r) => {
  if (!r.eligible) throw Error('不支持此照片');
  return { op: 'queue', id: r.id };
});
function run(data, name, args = {}) {
  const spec = tools.find((t) => t.name === name)?.inputSchema;
  if (
    !spec ||
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    spec.required.some((k) => !Object.hasOwn(args, k))
  )
    throw Error('工具参数不完整');
  for (const [k, v] of Object.entries(args)) {
    const s = spec.properties[k];
    if (
      !Object.hasOwn(spec.properties, k) ||
      (s.type === 'string'
        ? typeof v !== 'string' || !v.trim() || v.length > s.maxLength || /[\u0000-\u001f]/.test(v)
        : !Number.isFinite(v) ||
          v < s.minimum ||
          v > s.maximum ||
          (s.type === 'integer' && !Number.isInteger(v)))
    )
      throw Error('工具参数格式错误');
  }
  return handlers.get(name)(data, args);
}
function project(data, id) {
  const approved = data.plans.filter((p) => p.status === 'approved');
  const all = id === 'all';
  const plan = all ? null : approved.find((p) => p.id === id);
  if (!all && !plan) throw Error('请选择授权校区');
  const allowed = new Set(approved.map((p) => p.id));
  const out = { campus: all ? '全部校区' : plan.school + ' · ' + plan.name };
  for (const key of Object.keys(labels)) {
    out[key] = data[key]
      .filter((r) => (all ? allowed.has(r.campusId) : r.campusId === id))
      .map((r) => {
        const row = {};
        for (const k of 'id campusId venueId venueName floor windowName windowId displayName name kind title status revision createdAt archived floors version action dishId undone'.split(
          ' ',
        ))
          if (r[k] !== undefined) row[k] = r[k];
        if (key === 'dishes') row.price = r.price == null ? null : r.price / 100;
        row.hasImage = !!r.photo;
        row.eligible = !!r.job && r.status === 'pending';
        return row;
      });
  }
  return out;
}
module.exports = { tools, run, project };
