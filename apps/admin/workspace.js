'use strict';
async function workspace() {
  try {
    const state = await request('assistant');
    if (typeof paintAgentButton === 'function') paintAgentButton(state);
    const modeLabel =
      state.mode === 'read'
        ? '仅查询'
        : state.mode === 'suggest'
          ? '可提交建议'
          : state.mode === 'publish'
            ? '可审核并直接上架'
            : '全自动 Agent 运行中';
    const p = openPanel(
      '助手中心',
      state.mode === 'off'
        ? '点击顶部「启用 Agent」可长期全自动处理；也可在此选择单校区临时授权。'
        : state.campus +
            ' · ' +
            modeLabel +
            ' · ' +
            (state.expires ? new Date(state.expires).toLocaleTimeString() + ' 到期' : '长期有效'),
    );
    const apply = async (obj) => {
      await request('assistant', obj);
      await workspace();
    };
    if (state.mode === 'off') {
      const plans = scopeView.eligible();
      const id = p.field('共享范围', $('#campus').value || 'all', [
        ['全部校区（仅全自动 Agent）', 'all'],
        ...plans.map((s) => [s.school + ' · ' + s.name, s.id]),
      ]);
      const mode = p.field('允许的操作', 'agent', [
        ['全自动 Agent（长期有效，开放全部工具）', 'agent'],
        ['查询与巡检', 'read'],
        ['查询、巡检和提交变更建议', 'suggest'],
        ['查询、审核并直接上架窗口与菜单', 'publish'],
      ]);
      p.fields.append(
        node(
          'p',
          '开启「全自动 Agent」后长期有效，开放同步、打回、海报生成、合并上架与目录维护工具；仍禁止删除微信账号或审核商家认证照。',
        ),
      );
      p.button('开启授权', () => apply({ mode: mode.value, id: need(id) }));
      return;
    }
    p.button(
      '结束授权',
      () => {
        if (!state.proposals.length || confirm('未确认的建议将一并清除。继续吗？'))
          return apply({ mode: 'off' });
      },
      'danger',
    );
    p.button('刷新进度', workspace);
    p.fields.append(node('h3', '待确认 · ' + state.proposals.length));
    if (!state.proposals.length)
      p.fields.append(
        node('p', '在助手中说「检查这个校区的空菜单和缺图情况」。需要你确认的操作会出现在这里。'),
      );
    for (const s of state.proposals) {
      const card = node('div');
      card.className = 'proposal';
      card.append(node('strong', s.title), node('p', s.target));
      const c = s.command;
      const details = [
        c.label,
        c.floor,
        c.windowName,
        c.activityTitle,
        c.activityBody,
        c.note,
        ...(c.rows || []).map((x) => x.name + '　¥ ' + x.price),
      ].filter(Boolean);
      if (details.length) card.append(node('pre', details.join('\n')));
      const dismiss = () => request('assistant', { dismiss: s.id });
      card.append(
        action('忽略', () => apply({ dismiss: s.id })),
        action(
          '核对',
          () => {
            const r = data.submissions.find((x) => x.id === c.id);
            if (c.op === 'inspect' && r) return review(r);
            const f = openPanel(s.title, s.target);
            f.fields.append(node('pre', details.join('\n')));
            if (c.op === 'queue' && r?.job)
              f.button('交给助手读取原图', async () => {
                await request('task', { op: 'queue', id: r.job });
                await dismiss();
                await refreshTasks();
                await workspace();
              });
            else if (c.op !== 'inspect' && c.op !== 'queue')
              f.button('确认执行', async () => {
                if (!(await request('assistant')).proposals.some((x) => x.id === s.id))
                  throw Error('建议已过期');
                await commit(c, dismiss);
              });
          },
          'accent',
        ),
      );
      p.fields.append(card);
    }
    p.fields.append(node('h3', '本次调用 · 最近 50 条'));
    for (const h of state.history)
      p.fields.append(node('p', new Date(h.time).toLocaleTimeString() + '　' + h.name));
  } catch (e) {
    msg(e.message);
  }
}
function cards(rows) {
  const out = $('#tiles');
  out.replaceChildren();
  for (const r of rows) {
    const b = action('', () => detail(r));
    const menu = r.windowId
      ? r.price == null
        ? '待定价'
        : '¥ ' + r.price / 100
      : data.dishes.filter((x) => x.windowId === r.id && !x.archived).length + ' 道菜';
    b.append(
      picture(r),
      node('strong', r.displayName || r.name || r.windowName),
      node(
        'small',
        [r.venueName, r.floor, r.windowId ? r.windowName : '', menu, r.archived ? '已下架' : '']
          .filter(Boolean)
          .join(' · '),
      ),
    );
    out.append(b);
  }
}
function overview() {
  const out = $('#overview');
  out.replaceChildren();
  function block(title, cls = '') {
    const a = node('article');
    a.className = cls;
    a.append(node('h2', title));
    out.append(a);
    return a;
  }
  const scoped = (k) => (data[k] || []).filter((r) => scopeView.owns(r));
  const incoming = scoped('submissions'),
    pending = incoming.filter((s) => s.status === 'pending'),
    pics = incoming.filter((s) => s.photo);
  const work = block('', 'lead'),
    img = node('img'),
    text = node('div');
  img.src = pending.length ? 'inspect' : 'chef';
  work.replaceChildren(img, text);
  const draft = incoming.filter((s) => tasks.get(s.job)?.state === 'review').length;
  text.append(
    node(
      'h2',
      !loadedOnce
        ? '正在同步校园资料…'
        : pending.length
          ? '有 ' + pending.length + ' 条投稿待审核'
          : '投稿已处理完毕',
    ),
    node('p', draft ? '还有 ' + draft + ' 份菜单草稿等你核对。' : '查看最新照片，或检查还没有菜单的窗口。'),
  );
  work.append(
    action(
      pending.length ? '前往审核' : '查看照片',
      () => {
        if (pending.length) $('#metrics button').click();
        else $('#desk').click();
      },
      'accent',
    ),
  );
  const photos = block('最新照片');
  const line = (title, note, click, photo) => {
    const b = action('', click, 'flow');
    if (photo) b.append(picture(photo));
    b.append(node('strong', title), node('small', note));
    return b;
  };
  for (const r of pics.slice(0, 4))
    photos.append(
      line(r.windowName || r.title || r.venueName, statuses[r.status] || '查看', () => review(r), r),
    );
  if (!pics.length) photos.append(node('p', '此范围暂无照片'));
  const trend = block('近七日投稿'),
    chart = node('div');
  chart.className = 'barchart';
  const day = (t) => new Date(t + 28800000).toISOString().slice(0, 10);
  const points = Array.from({ length: 7 }, (_, i) => day(Date.now() - (6 - i) * 86400000)).map((d) => [
    d,
    incoming.filter((s) => s.createdAt && day(s.createdAt) === d).length,
  ]);
  const high = Math.max(1, ...points.map((x) => x[1]));
  for (const [date, n] of points) {
    const col = node('div'),
      bar = node('i');
    bar.style.height = 4 + (95 * n) / high + 'px';
    col.append(node('strong', n), bar, node('span', date.slice(5).replace('-', '/')));
    chart.append(col);
  }
  trend.append(chart, node('p', '共 ' + points.reduce((v, x) => v + x[1], 0) + ' 条 · 按北京时间统计'));
  const audit = block('最近变动');
  for (const r of scoped('revisions').slice(0, 4))
    audit.append(
      line(r.name, actionNames[r.action] || r.action, () => {
        $('nav button:last-child').click();
      }),
    );
  if (audit.children.length === 1) audit.append(node('p', '暂无操作记录'));
  const check = block('待完善菜单'),
    has = new Set(
      scoped('dishes')
        .filter((d) => !d.archived)
        .map((d) => d.windowId),
    );
  for (const r of scoped('windows')
    .filter((w) => !w.archived && !has.has(w.id))
    .slice(0, 4))
    check.append(line(r.displayName || r.windowName, r.venueName, () => detail(r)));
  if (check.children.length === 1) check.append(node('p', '当前范围没有空菜单'));
}
