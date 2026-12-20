'use strict';
// Public scores are computed once, never return raw aggregates for hidden windows.
const MIN_COUNT = 5,
  MAX_SCORE = 10,
  WINDOW_MIN = 7,
  TOP_FRACTION = 0.5;
function visible(summary, kind) {
  const n = summary?.count || 0;
  const raw = n ? summary.sum / n : 0;
  return {
    count: n,
    score:
      Number.isSafeInteger(n) &&
      n >= MIN_COUNT &&
      Number.isFinite(raw) &&
      raw <= MAX_SCORE &&
      (kind === 'venue' || raw >= WINDOW_MIN)
        ? Math.round(raw * 10) / 10
        : null,
  };
}
function top(items, kind, popular = false) {
  const eligible = items.filter((x) => visible(x, kind).score !== null);
  const prior = eligible.length
    ? eligible.reduce((a, x) => a + x.sum, 0) / eligible.reduce((a, x) => a + x.count, 0)
    : 7;
  return eligible
    .sort(
      (a, b) =>
        (popular ? b.count - a.count : 0) ||
        (b.sum + 5 * prior) / (b.count + 5) - (a.sum + 5 * prior) / (a.count + 5) ||
        b.count - a.count ||
        a.id.localeCompare(b.id),
    )
    .slice(0, Math.floor(eligible.length * TOP_FRACTION))
    .map((r, i) => ({
      id: r.targetId,
      name: r.name,
      location: r.location,
      rank: i + 1,
      ...(Number.isSafeInteger(r.price) ? { price: r.price } : {}),
      ...visible(r, kind),
    }));
}
module.exports = { visible, top, MIN_COUNT, MAX_SCORE, WINDOW_MIN, TOP_FRACTION };
// Cohorts are ranked independently; return neither raw sums nor below-cutoff entries.
function charts(rows, kind) {
  const browse = require('./browse');
  const groups = [
    ['best', '口碑榜', rows],
    ['popular', '人气榜', rows],
  ];
  if (kind === 'dish') {
    groups.push([
      'budget',
      '十元内',
      rows.filter((r) => Number.isSafeInteger(r.price) && r.price > 0 && r.price <= 1000),
    ]);
    for (const name of browse.categories.slice(1))
      groups.push([name, name, rows.filter((r) => (r.category || browse.category(r.name)) === name)]);
  }
  const boards = groups
    .map(([key, title, group]) => ({ key, title, items: top(group, kind, key === 'popular') }))
    .filter((b, i) => i < 2 || b.items.length);
  return { items: boards[0].items, boards };
}
function replies(r) {
  return (r?.replies || [])
    .filter((x) => !x.hidden)
    .map((x) => ({
      id: x.id,
      comment: x.comment,
      date: new Date(x.at + 28800000).toISOString().slice(0, 10),
      author: x.staff ? (x.merchantLabel || '认证工作人员') : '匿名同学',
    }));
}
module.exports.charts = charts;

module.exports.replies = replies;
