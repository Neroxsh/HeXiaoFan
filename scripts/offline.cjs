// Browser-only, generated from WCC and the same local test fixtures as render.cjs.
const fs = require('node:fs'),
  path = require('node:path');
module.exports = async ({ root, sheets, appCSS, api, config, campusId, meals, db }) => {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const query = (action, extra = {}) => api({ action, campusId, ...extra });
  const data = {
    campusId,
    meals,
    venues: await query('venues'),
    windows: [],
    dishes: [],
    ratings: {},
    history: await query('history'),
    impact: await query('impact', { id: 'example' }),
    account: await query('account'),
    ranking: await query('ranking'),
    foodRanking: {},
  };
  for (const kind of ['dish', 'window'])
    data.foodRanking[kind] = await query('foodRanking', { kind, charts: true });
  for (const v of data.venues) {
    const rows = await query('windowCatalog', { venueId: v.id });
    for (const x of rows.items || []) {
      const result = await query('windowInfo', { id: x.id });
      data.windows.push({ ...x, ...result.window });
    }
  }
  for (const id of Object.keys(db.dishes)) {
    const d = await query('dish', { id });
    if (d.dish) data.dishes.push(d.dish);
  }
  for (const [kind, rows] of [
    ['window', data.windows],
    ['dish', data.dishes],
    ['venue', data.venues],
  ]) {
    for (const { id, kind: type } of rows)
      if (kind !== 'venue' || type === '食堂')
        data.ratings[id] = {
          ...(await query('ratingDetail', { kind, id })),
          demoSum:
            db[kind === 'venue' ? 'venues' : kind === 'window' ? 'windows' : 'dishes']?.[id]?.rating?.sum ||
            0,
        };
  }
  const modules = [];
  for (const f of [
    ...fs
      .readdirSync(path.join(root, 'services'))
      .filter((x) => x.endsWith('.js'))
      .map((x) => 'services/' + x),
    'pages/schools/universities.js',
    ...config.pages.map((x) => x + '.js'),
  ]) {
    const source = f === 'services/config.js' ? 'module.exports={demo:false}' : read(f);
    modules.push(
      'modules[' +
        JSON.stringify('/' + f.slice(0, -3)) +
        ']=function(require,module,exports){\n' +
        source +
        '\n};',
    );
  }
  const templates = Object.entries(sheets).map(
    ([name, { source }]) =>
      'templates.' +
      name +
      '=(function(window){var $gwx,__WXML_GLOBAL__={wxs_nf_init:Object.keys(templates).length?true:undefined},$gwn,$gwl;\n' +
      source +
      '\nreturn $gwx("./' +
      ('pages/' + name) +
      '/index.wxml")})({});',
  );
  const css = (s) =>
    s.replaceAll('%%HERESUFFIX%%', '').replace(/%%\?(-?[\d.]+)rpx\?%%/g, (_, n) => Number(n) / 7.5 + 'vw');
  const code = [
    'const modules={}, templates={};',
    'const sampleCharts=(function(){const module={exports:{}};' +
      fs.readFileSync(path.join(root, '../../cloudfunctions/campus/browse.js'), 'utf8') +
      '\n const sampleBrowse=module.exports;module.exports={};const require=()=>sampleBrowse;' +
      fs.readFileSync(path.join(root, '../../cloudfunctions/campus/ratings.js'), 'utf8') +
      '\nreturn module.exports;})();',
    'const fixture=' + JSON.stringify(data) + ';',
    'const appCSS=' + JSON.stringify(css(appCSS)) + ';',
    'const sheets=' +
      JSON.stringify(Object.fromEntries(Object.entries(sheets).map(([n, s]) => [n, css(s.css)]))) +
      ';',
    'const tabs=' + JSON.stringify(config.tabBar.list) + ';',
    ...modules,
    ...templates,
    fs.readFileSync(path.join(__dirname, 'offline-runtime.js'), 'utf8'),
  ].join('\n');
  // Only announce a revision after the compiled UI and its local images are ready.
  const out = path.resolve(root, '../../node_modules/.hxf-render');
  fs.mkdirSync(out,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'try.fixture.html'),path.join(out,'try.html'));
  const shell = fs.readFileSync(path.join(__dirname, 'app.fixture.html'), 'utf8');
  const canonical = shell.replace(/src="local\.js(?:\?v=[\w-]+)?"/, 'src="local.js"');
  if (!canonical.includes('src="local.js"')) throw Error('Missing preview script');
  const hash = require('node:crypto').createHash('sha256').update(canonical).update(code);
  for (const file of fs.readdirSync(path.join(root, 'assets')).sort()) {
    if (/\.(png|jpe?g|webp|svg)$/i.test(file))
      hash.update(file).update(fs.readFileSync(path.join(root, 'assets', file)));
  }
  const version = hash.digest('hex').slice(0, 12);
  fs.writeFileSync(path.join(out, 'local.js'), 'const previewBuild = "' + version + '";\n' + code);
  fs.writeFileSync(
    path.join(out, 'app.html'),
    canonical.replace('src="local.js"', 'src="local.js?v=' + version + '"'),
  );
  fs.writeFileSync(path.join(out, 'build.js'), 'window.hxfRevision = "' + version + '";\n');
  console.log('Preview build', version);
};
