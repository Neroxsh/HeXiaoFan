const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createHash } = require('node:crypto');
const community = require('./community.cjs');

const mini = resolve(__dirname, '../apps/miniprogram');
const source = (name) => readFileSync(resolve(mini, name), 'utf8');

function getProject() {
  const app = JSON.parse(source('app.json'));
  const styles = [source('app.wxss')];
  const modules = {};
  const pages = {};
  const images = new Set(app.tabBar.list.flatMap((tab) => [tab.iconPath, tab.selectedIconPath]));

  function readModule(id) {
    if (Object.hasOwn(modules, id)) return;
    const code = source(id + '.js');
    modules[id] = code;
    for (const [, specifier] of code.matchAll(/\brequire\(['"]([.][^'"]+)['"]\)/g)) {
      const parent = new URL(id, 'https://miniprogram.local/');
      readModule(new URL(specifier, parent).pathname.slice(1).replace(/\.js$/, ''));
    }
  }

  for (const path of app.pages) {
    readModule(path);
    const template = source(path + '.wxml');
    let css = '';
    let config = {};
    try { css = source(path + '.wxss'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { config = JSON.parse(source(path + '.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const [, image] of template.matchAll(/\bsrc="\/(assets\/[^"]+)"/g)) images.add(image);
    pages[path] = { template, css, config };
  }

  const assets = Object.fromEntries([...images].map((name) => {
    const bytes = readFileSync(resolve(mini, name));
    return [name, 'data:image/png;base64,' + bytes.toString('base64')];
  }));
  const project = { app, assets, modules, pages, styles: styles.join('\n') };
  const revision = createHash('sha256').update(JSON.stringify(project)).digest('hex');
  return { ...project, revision };
}

const port = Number(process.env.HEXIAOFAN_PREVIEW_PORT || 4317);
createServer(async (request, response) => {
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(request.headers.host)) {
    response.writeHead(403).end();
    return;
  }
  const path = new URL(request.url, 'http://localhost').pathname;
  response.setHeader('Cache-Control', 'no-store');
  try {
    if (await community.route(request, response, path)) return;
    if (path === '/project.json' || path === '/revision') {
      const project = getProject();
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.end(JSON.stringify(path === '/revision' ? project.revision : project));
    } else if (path === '/' || path === '/preview.js' || path === '/preview.css') {
      const types = { '/': 'text/html', '/preview.js': 'text/javascript', '/preview.css': 'text/css' };
      response.setHeader('Content-Type', types[path] + '; charset=utf-8');
      response.end(readFileSync(resolve(__dirname, path === '/' ? 'index.html' : path.slice(1))));
    } else {
      response.writeHead(404).end();
    }
  } catch (error) {
    console.error(error.message);
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(error.message);
  }
}).listen(port, '127.0.0.1', () => {
  console.log('河小饭浏览器预览 http://127.0.0.1:' + port);
});
