import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeDemo, SECRET } from '../tools/demo-logs.mjs';
import { analyse } from '../skills/find-token-waste/scripts/waste-report.mjs';

const script = fileURLToPath(new URL('../skills/find-token-waste/scripts/waste-report.mjs', import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-report-')), demo = makeDemo(root);
const report = (...a) => spawnSync('node', [script, '--project', demo.project, ...a], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: demo.claude, CODEX_HOME: demo.codex } });
const req = (time, o = {}) => ({ request: { time, model: 'claude-sonnet-4-6', input: 0, write: 0, write1h: 0, read: 0, output: 0, ...o } });

test('prints no prompt, code, command or path from the logs', () => {
  const html = path.join(root, 'r.html');
  const all = [report(), report('--json'), report('--names')].map(r => { assert.equal(r.status, 0, r.stderr); return r.stdout; });
  report('--html', html); all.push(fs.readFileSync(html, 'utf8'));
  for (const t of all) { assert.ok(!t.includes(SECRET)); assert.ok(!t.includes('/demo/src')); assert.ok(!t.includes('reduce(')); }
  assert.ok(!all[0].includes('cart.js')); assert.ok(!all[1].includes('cart.js')); assert.ok(all[2].includes('cart.js'));
});
test('changes nothing in the logs', () => {
  const list = () => fs.readdirSync(root, { recursive: true }).filter(f => !f.endsWith('.html')).map(f => `${f} ${fs.statSync(path.join(root, f)).size} ${fs.statSync(path.join(root, f)).mtimeMs}`).join('\n');
  const before = list(); report(); assert.equal(list(), before);
});
test('finds the planted causes', () => {
  const [c, x] = JSON.parse(report('--json').stdout), ids = c.causes.map(k => k.id);
  for (const id of ['long', 'startup', 'misses', 'commands', 'repeats']) assert.ok(ids.includes(id), id);
  assert.deepEqual(c.totals.missWhy, { break: 2, model: 1, other: 0 }); assert.equal(c.totals.sessions, 4); assert.equal(c.totals.requests, 167);
  assert.equal(c.setup.skills, 24); assert.equal(c.setup.servers, 3); assert.ok(c.totals.couldTrimCount > 0);
  assert.equal(x.agent, 'codex'); assert.equal(x.totals.requests, 60);
});
test('the sums are right on a tiny example', () => {
  // Sonnet 4.6: $3 input, cache read a tenth, 5-minute write 1.25x, output 5x.
  const t = analyse([{ sub: false, steps: [req(1, { write: 10_000, output: 100 }), { result: { tool: 'Bash', program: 'git', chars: 8000 } }, req(2, { read: 10_000, write: 2000 }), req(3, { read: 12_000 })] }], 0);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
  near(t.total, 10_000 * 3.75 + 100 * 15 + 10_000 * 0.3 + 2000 * 3.75 + 12_000 * 0.3);
  near(t.commands, 2000 * (3.75 + 0.3)); near(t.startup, 3 * 10_000 * 0.3); assert.equal(t.missCount, 0);
});
test('a miss after compaction is not counted, one after a long break is', () => {
  const a = req(0, { write: 50_000 }), late = req(3600e3, { write: 50_000 });
  assert.equal(analyse([{ steps: [a, late] }], -1).missWhy.break, 1);
  assert.equal(analyse([{ steps: [a, { compact: true }, late] }], -1).missCount, 0);
});
test('reading a file again counts only when it did not change', () => {
  const read = { result: { tool: 'Read', key: '/a|||', chars: 4000 } }, edit = { result: { tool: 'Edit', edited: '/a', chars: 10 } };
  assert.equal(analyse([{ steps: [req(1), read, req(2), read, req(3)] }], 0).repeatCount, 1);
  assert.equal(analyse([{ steps: [req(1), read, req(2), edit, req(3), read, req(4)] }], 0).repeatCount, 0);
});
test('handles missing logs, broken lines and bad options', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-empty-')), env = { ...process.env, CLAUDE_CONFIG_DIR: empty, CODEX_HOME: empty };
  assert.match(spawnSync('node', [script], { encoding: 'utf8', env }).stdout, /No usage found/);
  fs.mkdirSync(`${empty}/projects/a`, { recursive: true }); fs.writeFileSync(`${empty}/projects/a/x.jsonl`, '{"type":"assistant"\n{"type":"assistant","message":{"usage":{}}}\n{"type":"user","message":{"content":[{"type":"tool_result"}]}}\n');
  assert.equal(spawnSync('node', [script, '--agent', 'claude'], { encoding: 'utf8', env }).status, 0);
  assert.equal(report('--days', 'x').status, 2); assert.equal(report('--bad').status, 2);
});
