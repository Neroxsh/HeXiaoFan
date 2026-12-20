'use strict';
const crypto = require('node:crypto');
const derive = require('node:util').promisify(crypto.scrypt);
async function keyOf(user, password, salt) {
  if (
    typeof user !== 'string' ||
    typeof password !== 'string' ||
    !user ||
    !password ||
    user.length > 80 ||
    password.length > 256
  )
    throw Error('登录失败');
  const bytes = await derive(JSON.stringify([user.trim(), password]), Buffer.from(salt, 'base64'), 32, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 180 * 1024 * 1024,
  });
  try {
    return crypto.createPrivateKey({
      key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), bytes]),
      type: 'pkcs8',
      format: 'der',
    });
  } finally {
    bytes.fill(0);
  }
}
function publicOf(key) {
  return crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
}
async function login(user, password) {
  const { salt, publicKey } = require('../../cloudfunctions/campus/identity');
  const key = await keyOf(user, password, salt);
  if (/^[a-f0-9]{28}$/.test(user)) return { delegate: user, key };
  return !publicKey || publicOf(key) === publicKey ? key : null;
}
function sign(key, env, cmd) {
  const body = Buffer.from(
    JSON.stringify({
      env,
      cmd,
      delegate: key.delegate,
      nonce: crypto.randomBytes(16).toString('hex'),
      at: Date.now(),
    }),
  ).toString('base64url');
  return {
    action: 'desktop',
    delegate: key.delegate,
    body,
    signature: crypto.sign(null, Buffer.from(body), key.key || key).toString('base64'),
  };
}
module.exports = { login, sign, keyOf, publicOf };
