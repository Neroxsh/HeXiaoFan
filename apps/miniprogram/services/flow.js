// Short-lived, in-memory transition data. Navigation never waits for layout or a network result.
const entries = new Map();
function rect(page, selector, done) {
  if (!page.createSelectorQuery) return;
  page
    .createSelectorQuery()
    .select(selector)
    .boundingClientRect((box) => {
      if (box && box.width > 0 && box.height > 0 && box.bottom > 0)
        done({ x: box.left, y: box.top, w: box.width, h: box.height });
    })
    .exec();
}
function source(page, id, src, selector, venue) {
  if (!src || !/^[\w-]+$/.test(id)) return;
  const ctx = { src, id, at: Date.now(), venue };
  page.returnTile = { ctx, selector };
  for (const [k, x] of entries) if (Date.now() - x.at > 4000) entries.delete(k);
  entries.set(id, ctx);
  rect(page, selector, (b) => {
    ctx.from = b;
    if (ctx.to && ctx.connect) ctx.connect();
  });
}
// The destination thumbnail itself is the moving element. Its final layout remains stable.
function preview(id, campusId) {
  const ctx = entries.get(id);
  return ctx?.venue?.campusId === campusId && Date.now() - ctx.at < 2400 ? ctx.venue : null;
}
function geometry(start, end) {
  return (
    '--fx:' +
    (start.x - end.x).toFixed(2) +
    'px;--fy:' +
    (start.y - end.y).toFixed(2) +
    'px;--sx:' +
    (start.w / end.w).toFixed(4) +
    ';--sy:' +
    (start.h / end.h).toFixed(4) +
    ';'
  );
}
function paint(page, src, start, end) {
  if (!start || !end || page.flowGone) return;
  const vars =
    geometry(start, end) +
    'width:' +
    end.w +
    'px;height:' +
    end.h +
    'px;left:' +
    end.x +
    'px;top:' +
    end.y +
    'px;';
  page.setData({ moving: { src, vars, fly: true } });
  clearTimeout(page.overlayTimer);
  page.overlayTimer = setTimeout(() => {
    if (!page.flowGone) page.setData({ moving: null });
  }, 440);
}
function enter(page, id, selector) {
  const ctx = entries.get(id);
  entries.delete(id);
  if (!ctx || Date.now() - ctx.at > 2400 || !page.createSelectorQuery) {
    if (page.data.preparing) page.setData({ preparing: false });
    return;
  }
  const finish = () => {
    clearTimeout(page.handoffTimer);
    ctx.connect = null;
    if (page.flowGone) return;
    const params = ctx.from && ctx.to ? geometry(ctx.from, ctx.to) : '';
    page.setData({ preparing: false, arrival: params });
  };
  ctx.connect = finish;
  page.handoffTimer = setTimeout(finish, 100);
  rect(page, selector, (b) => {
    if (!ctx.connect) return;
    ctx.to = b;
    if (ctx.from) finish();
  });
}
function resume(page) {
  const r = page.returnTile;
  if (!r) return;
  page.returnTile = null;
  if (!r.ctx.to) return;
  rect(page, r.selector, (b) => {
    if (page.flowGone) return;
    const back = { id: r.ctx.id, params: geometry(r.ctx.to, b) };
    page.setData({ backTile: back });
    clearTimeout(page.returnTimer);
    page.returnTimer = setTimeout(() => {
      if (!page.flowGone) page.setData({ backTile: null });
    }, 590);
  });
}
function add(page, id, src) {
  if (!src || !/^[\w-]+$/.test(id)) return;
  const epoch = (page.flyEpoch = (page.flyEpoch || 0) + 1);
  rect(page, '#food-' + id, (b) =>
    rect(page, '.tray-dock', (dest) => {
      if (epoch === page.flyEpoch)
        paint(page, src, b, { x: dest.x + 19, y: dest.y + 9, w: 34, h: 34 }, true);
    })
  );
}
function stop(page) {
  page.flowGone = true;
  clearTimeout(page.returnTimer);
  clearTimeout(page.handoffTimer);
  clearTimeout(page.overlayTimer);
}
module.exports = { source, enter, resume, add, stop, preview };
