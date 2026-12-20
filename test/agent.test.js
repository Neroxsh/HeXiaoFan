'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { spawnSync } = require('node:child_process');
test('菜单 MCP 只返回已选照片和草稿，校验价格、重复项、变更和过期任务', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-agent-'));
  const previous = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = tmp;
  t.after(() => {
    if (previous === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previous;
    fs.rmSync(tmp, { force: true, recursive: true });
  });
  const jobs = require('../apps/admin/agent.cjs');
  const id = 'a'.repeat(32);
  const bytes = fs.readFileSync(path.resolve('apps/miniprogram/assets/fan-lunch.png'));
  jobs.queue(id, '一楼', bytes);
  const calls = [
    ['initialize', {}],
    ['tools/list', {}],
    ...['menu_list', 'menu_image', 'menu_draft', 'publish'].map((name) => [
      'tools/call',
      {
        name,
        arguments:
          name === 'menu_list'
            ? {}
            : name === 'menu_draft'
              ? {
                  id,
                  rows: [
                    { name: '卤蛋', price: 1.5 },
                    { name: '汤面', price: null },
                  ],
                }
              : { id },
      },
    ]),
  ];
  const child = spawnSync(process.execPath, [require.resolve('../apps/admin/agent.cjs'), 'mcp'], {
    encoding: 'utf8',
    input:
      calls
        .map(([method, params], i) => JSON.stringify({ jsonrpc: '2.0', id: i, method, params }))
        .join('\n') + '\n',
  });
  assert.equal(child.status, 0);
  const answers = child.stdout
    .trim()
    .split(/\r?\n/)
    .map((x) => JSON.parse(x));
  assert.deepEqual(
    answers[1].result.tools.slice(0, 10).map((x) => x.name),
    [
      'menu_list',
      'menu_image',
      'menu_draft',
      'menu_queue',
      'menu_publish',
      'menu_reject',
      'campus_sync',
      'window_set_poster',
      'exec_catalog',
      'menu_next',
    ],
  );
  assert.equal(answers[1].result.tools.length, 68);
  assert.equal(JSON.parse(answers[2].result.content[0].text)[0].id, id);
  assert.equal(answers[3].result.content[1].data, bytes.toString('base64'));
  assert.equal(JSON.parse(answers[4].result.content[0].text).state, 'review');
  assert.ok(answers[5].error);
  assert.throws(() => jobs.image('../elsewhere'));
  assert.throws(() => jobs.draft(id, [{ name: '蛋', price: -1 }]));
  assert.throws(() =>
    jobs.draft(id, [
      { name: '卤蛋', price: 1 },
      { name: '卤 蛋', price: 1 },
    ]),
  );
  assert.deepEqual(jobs.draft(id), [
    { name: '卤蛋', price: '1.5' },
    { name: '汤面', price: '' },
  ]);
  const file = jobs.image(id).src;
  fs.writeFileSync(file, 'changed');
  assert.throws(() => jobs.image(id));
  assert.throws(() => jobs.draft(id));
  const meta = file.replace(/\.png$/, '.json');
  fs.writeFileSync(meta, JSON.stringify({ id, expires: 1 }));
  assert.equal(jobs.list().length, 0);
  jobs.prune();
  assert.equal(fs.existsSync(file), false);
});
