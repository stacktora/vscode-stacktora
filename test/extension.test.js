const test = require('node:test');
const assert = require('node:assert/strict');
const jsonc = require('jsonc-parser');
const { runPolicyAudit } = require('../src/policyAudit.js');

test('no policy fields -> empty results', () => {
  const results = runPolicyAudit({ manifest: { stack: { runtime: 'node' } }, company: { policy: {} } });
  assert.equal(results.length, 0);
});

test('allowedRuntimes: fail includes correct json path', () => {
  const results = runPolicyAudit({
    manifest: { stack: { runtime: 'ruby' } },
    company: { policy: { allowedRuntimes: ['node'] } },
  });
  assert.equal(results[0].ok, false);
  assert.deepEqual(results[0].path, ['stack', 'runtime']);
});

test('requiredTools: path points at the specific tool key', () => {
  const results = runPolicyAudit({
    manifest: { stack: { tools: { linter: 'eslint' } } },
    company: { policy: { requiredTools: { linter: 'eslint', formatter: 'prettier' } } },
  });
  const formatter = results.find(r => r.label.startsWith('tools.formatter'));
  assert.equal(formatter.ok, false);
  assert.deepEqual(formatter.path, ['stack', 'tools', 'formatter']);
});

test('bannedDatastores / allowedDatastores both point at the datastores array', () => {
  const banned = runPolicyAudit({
    manifest: { stack: { datastores: ['mongo'] } },
    company: { policy: { bannedDatastores: ['mongo'] } },
  });
  assert.deepEqual(banned[0].path, ['stack', 'datastores']);

  const allowed = runPolicyAudit({
    manifest: { stack: { datastores: ['postgres', 'mongo'] } },
    company: { policy: { allowedDatastores: ['postgres'] } },
  });
  assert.deepEqual(allowed[0].path, ['stack', 'datastores']);
});

test('requireEnvSource: path points at config.env', () => {
  const results = runPolicyAudit({
    manifest: { stack: { config: { env: [{ key: 'DB_URL' }] } } },
    company: { policy: { requireEnvSource: true } },
  });
  assert.equal(results[0].ok, false);
  assert.deepEqual(results[0].path, ['stack', 'config', 'env']);
});

test('requireHealthGate: path points at config.healthGate', () => {
  const results = runPolicyAudit({
    manifest: { stack: { config: {} } },
    company: { policy: { requireHealthGate: true } },
  });
  assert.deepEqual(results[0].path, ['stack', 'config', 'healthGate']);
});

test('multiple simultaneous violations all reported with distinct paths', () => {
  const results = runPolicyAudit({
    manifest: { stack: { runtime: 'ruby', datastores: ['mongo'] } },
    company: { policy: { allowedRuntimes: ['node'], bannedDatastores: ['mongo'], requireHealthGate: true } },
  });
  assert.equal(results.length, 3);
  assert.ok(results.every(r => r.ok === false));
  const paths = results.map(r => r.path.join('.'));
  assert.deepEqual(paths, ['stack.runtime', 'stack.datastores', 'stack.config.healthGate']);
});

// ---- JSON path -> real document offset, via jsonc-parser (same library the
// extension uses to turn a violation's `path` into an editor Range) ----

test('jsonc-parser resolves stack.runtime to the correct node text', () => {
  const text = '{\n  "stack": {\n    "runtime": "ruby"\n  }\n}\n';
  const tree = jsonc.parseTree(text);
  const node = jsonc.findNodeAtLocation(tree, ['stack', 'runtime']);
  assert.ok(node);
  const value = text.slice(node.offset, node.offset + node.length);
  assert.equal(value, '"ruby"');
});

test('jsonc-parser resolves a nested array field (stack.datastores)', () => {
  const text = '{"stack":{"datastores":["postgres","mongo"]}}';
  const tree = jsonc.parseTree(text);
  const node = jsonc.findNodeAtLocation(tree, ['stack', 'datastores']);
  assert.ok(node);
  assert.equal(node.type, 'array');
});

test('jsonc-parser returns undefined for a path that does not exist in the document', () => {
  const text = '{"stack":{"runtime":"node"}}';
  const tree = jsonc.parseTree(text);
  const node = jsonc.findNodeAtLocation(tree, ['stack', 'config', 'healthGate']);
  assert.equal(node, undefined);
});
