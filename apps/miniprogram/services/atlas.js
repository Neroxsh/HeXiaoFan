const { history } = require('./plate');
const { symbol, yuan } = require('./catalog');
const { chinaDay } = require('./records');
const kind = {
  noodles: '面食',
  rice: '米饭粥品',
  dumpling: '包点',
  drink: '饮品',
  egg: '蛋类',
  leaf: '果蔬',
  soup: '其他',
};
function report(rows, campus, month, venues = []) {
  const first = new Map(),
    places = new Map(),
    days = {},
    kinds = {},
    names = new Map(),
    loc = new Map();
  let cost = 0,
    paid = 0,
    count = 0,
    total = 0;
  for (const m of rows.filter((m) => m.campusId === campus).sort((a, b) => a.day.localeCompare(b.day))) {
    const routes = history(m);
    const dishes = routes.length ? routes : m.items?.length ? m.items : [m];
    const active = m.day.slice(0, 7) === month;
    if (active) {
      count++;
      days[m.day] = (days[m.day] || 0) + 1;
      if (Number.isInteger(m.cents)) {
        cost += m.cents;
        paid++;
      }
    }
    const touched = new Set();
    for (const d of dishes) {
      if (!d.name) continue;
      const key = d.name.trim();
      if (!first.has(key)) first.set(key, m.day);
      if (d.venueId && d.windowId) {
        if (!places.has(d.venueId))
          places.set(d.venueId, { id: d.venueId, name: d.venueName, windows: new Map() });
        const ws = places.get(d.venueId).windows;
        if (!ws.has(d.windowId))
          ws.set(d.windowId, {
            id: d.windowId,
            name: d.windowLabel || d.windowName,
            first: m.day,
            count: 0,
          });
        if (!touched.has(d.windowId)) {
          ws.get(d.windowId).count++;
          if (active) loc.set(d.venueId, (loc.get(d.venueId) || 0) + 1);
          touched.add(d.windowId);
        }
      }
      if (active) {
        const t = symbol(key);
        kinds[t] = (kinds[t] || 0) + 1;
        names.set(key, (names.get(key) || 0) + 1);
        total++;
      }
    }
  }
  const [year, mo] = month.split('-').map(Number);
  const length = new Date(Date.UTC(year, mo, 0)).getUTCDate();
  const blanks = (new Date(Date.UTC(year, mo - 1, 1)).getUTCDay() + 6) % 7;
  const calendar = Array.from({ length: length + blanks }, (_, i) => {
    const n = i + 1 - blanks,
      id = month + '-' + String(n).padStart(2, '0');
    return {
      id,
      label: n > 0 ? n : '',
      future: id > chinaDay(),
      count: days[id] || 0,
      shade: Math.min(3, days[id] || 0),
    };
  });
  const distribution = Object.entries(kinds)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => ({ id, label: kind[id], n, width: Math.round((n * 100) / total) }));
  const food = [...names]
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => ({ name, n, first: first.get(name), fresh: first.get(name).startsWith(month) }));
  const top = [...loc].sort((a, b) => b[1] - a[1])[0];
  const lit = places.size;
  const stops = [...places.values()].map((x) => ({
    ...x,
    windows: [...x.windows.values()],
    label: venues.find((v) => v.id === x.id)?.displayName || x.name,
  }));
  const untouched = venues
    .filter((v) => !places.has(v.id) && require('./venue-types').food(v.kind))
    .map((v) => ({ id: v.id, label: v.displayName || v.name, windows: [] }));
  return {
    calendar,
    distribution,
    count,
    food,
    spent: paid ? yuan(cost) : '—',
    days: Object.keys(days).length,
    lit,
    stops: [...stops, ...untouched],
    top: top ? places.get(top[0]).name : '',
    fresh: food.filter((x) => x.fresh).length,
    windows: stops.reduce((n, v) => n + v.windows.length, 0),
  };
}
module.exports = { report };
