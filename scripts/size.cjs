const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '../apps/miniprogram');
const app = require('../apps/miniprogram/app.json');
const groups = { main: 0 },
  paths = new Set();
for (const sub of app.subPackages) groups[sub.root] = 0;
for (const item of fs.readdirSync(root, { recursive: true })) {
  const file = path.join(root, item),
    stat = fs.statSync(file);
  if (!stat.isFile()) continue;
  const name = item.replaceAll('\\', '/');
  paths.add(name);
  const sub = app.subPackages.find((p) => name.startsWith(p.root + '/'));
  groups[sub?.root || 'main'] += stat.size;
}
for (const p of [...app.pages, ...app.subPackages.flatMap((s) => s.pages.map((n) => s.root + '/' + n))]) {
  for (const ext of ['.js', '.wxml']) if (!paths.has(p + ext)) throw Error('Missing ' + p + ext);
}
for (const p of paths)
  if (/\.(wxml|wxss|js|json)$/.test(p)) {
    const code = fs.readFileSync(path.join(root, p), 'utf8');
    for (const [asset] of code.matchAll(/assets\/[a-zA-Z0-9_-]+\.(?:png|jpg)/g))
      if (!paths.has(asset)) throw Error(p + ': ' + asset);
  }
console.log(
  groups,
  'raw total',
  Object.values(groups).reduce((a, b) => a + b, 0),
);
if (groups.main > 1650 * 1024) throw Error('Main source budget exceeded');
