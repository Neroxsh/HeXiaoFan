const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { handler } = require('../cloudfunctions/campus/domain');
const { openStore } = require('./database.cjs');

const exec = promisify(execFile);
const profile = process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache');
const workspace = process.env.HEXIAOFAN_PREVIEW_DATA || path.join(profile, 'HeXiaoFan', 'preview-v2');
const database = openStore(path.join(workspace, 'state.json'));
const maxImage = 8 * 1024 * 1024;
const getToken = (fileID) => /^\/media\/([a-z0-9]{26,31})$/.exec(fileID || '')?.[1] || '';
const imageFile = (token) => path.join(workspace, 'images', token + '.img');

function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

const media = {
  path: getToken,
  async check(fileID) {
    try { await fs.access(imageFile(getToken(fileID))); } catch { throw Error('图片未上传成功'); }
  },
  async urls(files) { return Object.fromEntries(files.map((file) => [file, file])); }
};

async function recognize(fileID) {
  await media.check(fileID);
  try {
    const { stdout } = await exec(process.execPath, [path.join(__dirname, 'recognize.cjs'), imageFile(getToken(fileID))],
      { timeout: 30000, windowsHide: true });
    return JSON.parse(stdout);
  } catch { throw Error('识别失败，可手动填写或换一张图'); }
}

async function readBody(request, cap) {
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > cap) throw Error('文件过大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function json(response, data, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
}

async function route(request, response, pathname) {
  if (pathname !== '/community' && pathname !== '/upload' && !pathname.startsWith('/media/')) return false;
  if (request.headers.origin && request.headers.origin !== 'http://' + request.headers.host) { response.writeHead(403).end(); return true; }
  try {
    if (request.method === 'POST' && pathname === '/community') {
      const event = JSON.parse((await readBody(request, 64 * 1024)).toString());
      const role = ['student', 'merchant', 'admin'].includes(event.previewRole) ? event.previewRole : 'student';
      const result = await handler({ store: database, recognize, media, openId: 'preview-' + role,
        isAdmin: (id) => id === 'preview-admin', source: 'preview' })(event);
      json(response, result);
    } else if (request.method === 'POST' && pathname === '/upload') {
      const uploadPath = new URL(request.url, 'http://127.0.0.1').searchParams.get('path') || '';
      const token = /^incoming\/([a-z0-9]{26,31})\.jpg$/.exec(uploadPath)?.[1];
      const ticket = token && await database.get('uploads', token);
      if (!ticket || Date.now() - ticket.createdAt > 3600000) throw Error('上传凭据无效');
      const bytes = await readBody(request, maxImage);
      if (!imageType(bytes)) throw Error('请选择 JPEG、PNG 或 WebP 图片');
      await fs.mkdir(path.join(workspace, 'images'), { recursive: true });
      await fs.writeFile(imageFile(token), bytes, { flag: 'wx' });
      json(response, { fileID: '/media/' + token });
    } else if (request.method === 'GET' && getToken(pathname)) {
      const bytes = await fs.readFile(imageFile(getToken(pathname)));
      response.writeHead(200, { 'content-type': imageType(bytes), 'x-content-type-options': 'nosniff' }).end(bytes);
    } else {
      response.writeHead(404).end();
    }
  } catch (error) {
    json(response, { error: error.code === 'ENOENT' ? '没有找到图片' : (error.message || '操作失败') }, pathname === '/community' ? 200 : 400);
  }
  return true;
}

module.exports = { route };
