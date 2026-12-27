import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recognise, trim, trimLines, saveFull } from '../skills/work-within-usage-limits/scripts/trim-core.mjs';
import { run } from '../bench/survival.mjs';
import { FORMATS, rng } from '../bench/formats.mjs';

const at = p => fileURLToPath(new URL(`../${p}`, import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ts-test-'));
const pytest = FORMATS.pytest.make(rng(1)).join('\n');
const hook = (input, env = {}, file = 'hooks/trim-hook.mjs') => {
  const data = tmp(), r = spawnSync('node', [at(file)], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_DATA: data, ...env } });
  assert.equal(r.status, 0); assert.equal(r.stderr, '');
  return { out: r.stdout ? JSON.parse(r.stdout) : null, data };
};
const call = (over = {}, response = {}) => ({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'pytest -v' }, tool_response: { stdout: pytest, stderr: '', interrupted: false, isImage: false, extra: 1, ...response }, ...over });

test('recognises test, build, install and log commands', () => {
  for (const c of ['npm test', 'cd app && npm run build 2>&1', 'CI=1 npx jest --ci', 'uv run pytest -v', 'go test ./... || true', 'npm test; echo "exit $?"', './gradlew test', 'docker compose logs api', 'cargo build --release', 'python3 -m unittest'])
    assert.ok(recognise(c), c);
});
test('leaves everything else alone', () => {
  for (const c of ['cat a.log', 'npm test | tail -5', 'npm test > out.txt', 'npm test; cat notes.md', 'git diff', 'npm run dev', 'echo $(npm test)', 'npm test &', 'node app.js', 'python3 x.py', 'echo "npm test"', 'npm test "unclosed', '', null, undefined])
    assert.equal(recognise(c), null, String(c));
});
test('every planted failure survives in every format', () => {
  const { rows, misses } = run();
  assert.deepEqual(misses, []); assert.ok(rows.reduce((n, r) => n + r.planted, 0) > 1500);
});
test('kept lines are unchanged and in order, and hidden lines are counted', () => {
  for (const f of Object.values(FORMATS)) {
    const before = f.make(rng(3)), r = trimLines(before.join('\n'), recognise(f.command)); let i = 0, counted = 0;
    for (const line of r.text.split('\n')) {
      const m = /^\[(\d+) routine lines hidden\]$/.exec(line) ?? /^\[line above repeated (\d+) more times\]$/.exec(line);
      if (m) { i += Number(m[1]); counted += Number(m[1]); } else assert.equal(line, before[i++]);
    }
    assert.equal(i, before.length); assert.equal(counted, r.hidden + r.repeated);
  }
});
test('repeated lines are folded, but never lines that look like trouble', () => {
  const beat = Array.from({ length: 50 }, (_, i) => `10:00:${String(i).padStart(2, '0')} GET /health 200`), bad = Array.from({ length: 50 }, () => 'ERROR db refused');
  const r = trimLines([...beat, ...bad, ...beat].join('\n'), ['misc']).text;
  assert.equal(r.match(/ERROR db refused/g).length, 50); assert.match(r, /repeated 3\d more times/);
});
test('short output, and output with little to hide, is left alone', () => {
  assert.equal(trim('pytest -v', 'x PASSED\n'.repeat(20)), null);
  assert.equal(trim('pytest -v', Array.from({ length: 300 }, (_, i) => `line number ${i} of output`).join('\n')), null);
});
test('no full copy, no trimming', () => assert.throws(() => trim('pytest -v', pytest, () => { throw new Error('disk full'); })));
test('the full copy is complete, private and tidied up', () => {
  const dir = path.join(tmp(), 'full'), file = saveFull(pytest, dir);
  assert.equal(fs.readFileSync(file, 'utf8'), pytest);
  if (process.platform !== 'win32') { assert.equal(fs.statSync(file).mode & 0o777, 0o600); assert.equal(fs.statSync(dir).mode & 0o777, 0o700); }
  const old = new Date(Date.now() - 9 * 864e5), mine = path.join(dir, '20250101-000000-abcdef12.log'), theirs = path.join(dir, 'notes.log');
  for (const f of [mine, theirs]) { fs.writeFileSync(f, 'x'); fs.utimesSync(f, old, old); }
  saveFull('again', dir);
  assert.ok(!fs.existsSync(mine)); assert.ok(fs.existsSync(theirs)); assert.ok(fs.existsSync(file));
});
test('hook: shortens a recognised output and keeps the other fields', () => {
  const { out, data } = hook(call()), o = out.hookSpecificOutput;
  assert.equal(o.hookEventName, 'PostToolUse'); assert.equal(o.updatedToolOutput.extra, 1); assert.equal(o.updatedToolOutput.stderr, '');
  assert.ok(o.updatedToolOutput.stdout.length < pytest.length * 0.75);
  const file = /Full output: (.*)\]$/.exec(o.updatedToolOutput.stdout)[1];
  assert.ok(file.startsWith(data)); assert.equal(fs.readFileSync(file, 'utf8'), pytest);
});
test('hook: stays silent whenever it is not sure', () => {
  const silent = [call({ tool_input: { command: 'cat x' } }), call({ tool_name: 'Read' }), call({ turn_id: 'codex' }), call({ hook_event_name: 'PostToolUseFailure' }), call({ tool_response: 'Exit code 1' }), call({ tool_input: undefined }),
    call({}, { interrupted: true }), call({}, { isImage: true }), call({}, { backgroundTaskId: 'b' }), call({}, { persistedOutputPath: '/x' }), call({}, { stdout: undefined }), 'not json', ''];
  for (const s of silent) assert.equal(hook(s).out, null);
  assert.equal(hook(call(), { TOKEN_STRETCH: 'off' }).out, null);
});
test('hook: stays silent when the full copy cannot be saved', () => {
  const blocked = path.join(tmp(), 'a-file'); fs.writeFileSync(blocked, '');
  assert.equal(hook(call(), { CLAUDE_PLUGIN_DATA: blocked }).out, null);
});
test('long-session hook: speaks once per step, and again after it grew', () => {
  const file = path.join(tmp(), 's.jsonl'), data = tmp(), env = { CLAUDE_PLUGIN_DATA: data };
  const ask = tokens => { fs.writeFileSync(file, `${JSON.stringify({ type: 'assistant', message: { model: 'm', usage: { input_tokens: 1, cache_read_input_tokens: tokens } } })}\n`); return hook({ hook_event_name: 'Stop', session_id: 'a/../b', transcript_path: file }, env, 'hooks/long-session-hook.mjs').out; };
  assert.equal(ask(90_000), null); assert.match(ask(130_000).systemMessage, /130k/); assert.equal(ask(150_000), null); assert.ok(ask(210_000)); assert.equal(ask(40_000), null); assert.ok(ask(120_000));
  assert.deepEqual(Object.keys(ask(230_000)), ['systemMessage']); // nothing that reaches the model
  assert.equal(hook({ hook_event_name: 'Stop', session_id: 'x', transcript_path: '/nope' }, env, 'hooks/long-session-hook.mjs').out, null);
});

const wrapper = at('skills/work-within-usage-limits/scripts/trim-output.mjs');
const wrap = (...a) => spawnSync('node', [wrapper, ...a], { encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_DATA: tmp() } });
test('wrapper: same exit code and output for a command it does not know', () => {
  for (const code of [0, 1, 7]) { const r = wrap('--', 'node', '-e', `console.log('a b');console.error('c');process.exit(${code})`); assert.equal(r.status, code); assert.deepEqual(r.stdout.trim().split('\n').sort(), ['a b', 'c']); }
  assert.equal(wrap('--', 'no-such-program-here').status, 127); assert.equal(wrap().status, 2);
});
test('wrapper: starts npm, which is a .cmd file on Windows', () => {
  const r = wrap('--', 'npm', '--version'); assert.equal(r.status, 0); assert.match(r.stdout, /^\d+\.\d+/);
});
test('wrapper: works through the shell and reports a killed command', { skip: process.platform === 'win32' }, () => {
  assert.equal(wrap('-c', 'echo one && exit 3').status, 3); assert.equal(wrap('-c', 'kill -9 $$').status, 137);
});
test('known limit: bad news written exactly like a pass can be hidden from view, but is in the full copy', () => {
  const lines = FORMATS.vitest.make(rng(1)); lines.splice(80, 0, ' ✓ uploaded 0 files');
  let saved; const r = trim('npx vitest run', lines.join('\n'), t => { saved = t; return '/full.log'; });
  assert.ok(!r.text.includes('uploaded 0 files')); assert.ok(saved.includes('uploaded 0 files'));
});
