// Verify portfolio invariants without external dependencies.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

// 1. Ensure the published web demo uses the exact same auto-layout engine tested by npm test.
const [srcLayout, demoLayout] = await Promise.all([
  readFile(new URL('wwwroot/auto-layout.js', root), 'utf8'),
  readFile(new URL('docs/editor/auto-layout.js', root), 'utf8')
]);
assert.equal(
  demoLayout.replace(/\r\n/g, '\n'),
  srcLayout.replace(/\r\n/g, '\n'),
  'docs/editor/auto-layout.js must stay identical to wwwroot/auto-layout.js'
);

// 2. Validate recorded example JSON artifacts.
for (const rel of ['examples/area-inspection.json', 'examples/area-inspection.result.json']) {
  const raw = await readFile(new URL(rel, root), 'utf8');
  const parsed = JSON.parse(raw);
  assert.equal(typeof parsed, 'object', `${rel} must parse to an object`);
  assert.ok(parsed !== null, `${rel} must not be null`);
}

// 3. Validate example graph & result consistency.
const graph = JSON.parse(await readFile(new URL('examples/area-inspection.json', root), 'utf8'));
const result = JSON.parse(await readFile(new URL('examples/area-inspection.result.json', root), 'utf8'));
assert.equal(graph.nodes.length, 5, 'Example graph should contain 5 nodes');
assert.equal(result.summary.execution, 'succeeded');
assert.equal(result.summary.verdict, 'pass');

console.log('Portfolio verification passed.');
