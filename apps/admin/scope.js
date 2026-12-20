'use strict';
function directoryView() {
  const school = document.querySelector('#school'),
    campus = document.querySelector('#campus'),
    list = document.querySelector('#schools');
  let index = new Map(),
    groups = new Map(),
    active = '',
    plans = [];
  const remember = () => {
    try {
      localStorage.setItem('fan.scope', JSON.stringify([active, campus.value]));
    } catch {}
  };
  function choose(s, id = '') {
    active = groups.has(s) ? s : '';
    school.value = active;
    const entries = groups.get(active) || [];
    campus.replaceChildren(new Option('全部校区', ''), ...entries.map((p) => new Option(p.name, p.id)));
    campus.disabled = !active;
    campus.value = entries.some((p) => p.id === id) ? id : '';
    remember();
  }
  function init(rows) {
    plans = rows;
    index = new Map(rows.map((p) => [p.id, p]));
    groups = new Map();
    for (const p of rows)
      if (p.status === 'approved') {
        if (!groups.has(p.school)) groups.set(p.school, []);
        groups.get(p.school).push(p);
      }
    list.replaceChildren(...Array.from(groups.keys(), (name) => new Option(name, name)));
    let saved = [];
    try {
      saved = JSON.parse(localStorage.getItem('fan.scope')) || [];
    } catch {}
    choose(saved[0], saved[1]);
  }
  function match(p) {
    return (!active || p?.school === active) && (!campus.value || p?.id === campus.value);
  }
  function owns(r, type) {
    if (type === 'plans') return match(r);
    if (type === 'accounts' || type === 'admins')
      return (
        !active || r.root || match(index.get(r.campusId)) || grants(r).some((id) => match(index.get(id)))
      );
    return match(index.get(r.campusId));
  }
  function grants(r) {
    return r.adminCampusIds || (r.adminCampusId ? [r.adminCampusId] : []);
  }
  function label(id) {
    const p = index.get(id);
    return p ? p.school + ' · ' + p.name : id ? '待核对归属' : '全平台';
  }
  function bind(reset) {
    school.onfocus = () => school.select();
    school.oninput = () => {
      const s = school.value.trim();
      if (!s || groups.has(s)) {
        choose(s);
        reset();
      }
    };
    school.onchange = () => {
      const q = school.value.trim();
      if (q === active) return;
      const hits = [...groups.keys()].filter((s) => s.includes(q));
      if (q && !groups.has(q) && hits.length !== 1) {
        school.value = active;
        return;
      }
      choose(groups.has(q) ? q : q ? hits[0] : '');
      reset();
    };
    campus.onchange = () => {
      remember();
      reset();
    };
    document.querySelector('#allSchools').onclick = () => {
      choose('');
      reset();
    };
  }
  return {
    init,
    owns,
    bind,
    grants,
    label,
    lookup: (id) => index.get(id),
    jump: (id) => choose(index.get(id)?.school, id),
    eligible: () => plans.filter((x) => x.status === 'approved' && match(x)),
  };
}
function permissionPanel(p, user, data, scope, commit) {
  const { field, button, fields } = p;
  const target = field('微信用户', user?.ref || '', [
    ['请选择用户', ''],
    ...data.accounts
      .filter((x) => !x.root && (user ? x.ref === user.ref : !x.desktopAdmin))
      .map((x) => [x.name + ' · ' + x.id, x.ref]),
  ]);
  target.disabled = !!user;
  const previous = scope.grants(user || {}),
    ids = new Set(previous);
  const toggle = (label, checked) => {
    const wrap = document.createElement('label'),
      el = document.createElement('input');
    wrap.className = 'grantToggle';
    el.type = 'checkbox';
    el.checked = checked;
    wrap.append(el, label);
    fields.append(wrap);
    return el;
  };
  const query = field('搜索学校或校区'),
    chips = document.createElement('div'),
    choices = document.createElement('div');
  choices.className = 'choices';
  chips.className = 'chips';
  fields.append(chips, choices);
  const review = toggle('审核投稿', !user?.adminPermissions || user.adminPermissions.includes('review'));
  const catalog = toggle(
    '维护目录与菜单',
    !user?.adminPermissions || user.adminPermissions.includes('catalog'),
  );
  const issue = toggle(
    user?.desktopAdmin ? '重置电脑端登录密码' : '生成独立的电脑端登录账号',
    !user?.desktopAdmin,
  );
  function pick(id, name, remove) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = (remove ? '× ' : '＋ ') + name;
    b.onclick = () => {
      if (remove) ids.delete(id);
      else ids.add(id);
      render();
    };
    return b;
  }
  function render() {
    const q = query.value.trim();
    chips.replaceChildren(...Array.from(ids, (id) => pick(id, scope.label(id), true)));
    choices.replaceChildren(
      ...data.plans
        .filter(
          (x) =>
            x.status === 'approved' && !ids.has(x.id) && [x.school, x.name, x.city].join(' ').includes(q),
        )
        .slice(0, 35)
        .map((x) => pick(x.id, scope.label(x.id), false)),
    );
  }
  query.oninput = render;
  render();
  button(user?.desktopAdmin ? '保存权限' : '确认授权', () => {
    const a = data.accounts.find((x) => x.ref === target.value);
    if (!a || !ids.size || !(review.checked || catalog.checked)) throw Error('请选择用户、校区和权限');
    return commit({
      op: 'role',
      id: a.ref,
      enabled: true,
      grantVersion: a.grantVersion || 0,
      campusIds: [...ids],
      previous,
      permissions: [...(review.checked ? ['review'] : []), ...(catalog.checked ? ['catalog'] : [])],
      issueLogin: issue.checked,
      confirmName: a.name,
    });
  });
  if (user?.desktopAdmin)
    button(
      '撤销全部权限',
      () => {
        if (confirm('撤销全部校区权限和电脑端登录？'))
          return commit({
            op: 'role',
            id: user.ref,
            confirmName: user.name,
            enabled: false,
            previous,
            grantVersion: user.grantVersion || 0,
          });
      },
      'danger',
    );
}
