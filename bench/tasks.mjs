// Runs small real tasks in Claude Code with and without the plugin, and grades
// the results with checks the agent never sees. THIS USES YOUR PLAN.
//   node bench/tasks.mjs --check                 test the graders, uses nothing
//   node bench/tasks.mjs --run [--repeats 3] [--only fix-bug] [--model claude-sonnet-5-6] [--write]
// Set CLAUDE_BIN to choose the claude program. Each run stops at $0.50 list price.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const put = (d, f, t) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const areas = ['orders', 'users', 'search', 'reports', 'uploads', 'settings'], verbs = ['returns the total', 'sorts by date', 'keeps the order', 'formats the price', 'loads the next page', 'updates the count'];

// 180 passing tests, so that a full run prints a long output.
function base(dir) {
  put(dir, 'package.json', JSON.stringify({ name: 'shop', version: '1.0.0', type: 'module', scripts: { test: 'node --test', build: 'node build.js' } }, null, 2));
  put(dir, 'README.md', '# Shop\n\nRun `npm test` for the tests and `npm run build` for the build.\n');
  put(dir, 'src/sum.js', 'export const sum = list => list.reduce((a, b) => a + b, 0);\n');
  for (const a of areas) put(dir, `test/${a}.test.js`, `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { sum } from '../src/sum.js';\n\n${Array.from({ length: 30 }, (_, i) => `test('${a} ${verbs[i % 6]} ${i + 1}', () => assert.equal(sum([${i}, 1]), ${i + 1}));`).join('\n')}\n`);
}
const passes = (dir, code) => {
  const f = path.join(dir, '.hidden-check.mjs'); fs.writeFileSync(f, `import assert from 'node:assert/strict';\n${code}`);
  const ok = spawnSync('node', [f], { cwd: dir }).status === 0; fs.unlinkSync(f); return ok;
};
const suiteOk = dir => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return spawnSync('npm', ['test'], { cwd: dir, env }).status === 0; };

const CART = (rate, floor) => `// Prices are whole cents. A discount of 10 means 10 percent off, rounded to the nearest cent.\nexport function total(items, discount = 0) {\n  const full = items.reduce((n, i) => n + i.price * i.qty, 0);\n  return Math.${floor}(full * (1 - discount / ${rate}));\n}\n`;
const UNITS = extra => `{\n  "metre": 1,\n  "kilometre": 1000,\n${extra}  "centimetre": 0.01\n}\n`;

export const TASKS = {
  'fix-bug': {
    prompt: 'Some tests fail in this project. Run npm test, find the cause, and fix the code. Do not change the tests.',
    make: d => { base(d); put(d, 'src/cart.js', CART(100, 'floor')); put(d, 'test/cart.test.js', `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { total } from '../src/cart.js';\n\ntest('cart adds the items', () => assert.equal(total([{ price: 250, qty: 2 }]), 500));\ntest('cart applies a discount', () => assert.equal(total([{ price: 101, qty: 1 }], 10), 91));\n`); },
    solve: d => put(d, 'src/cart.js', CART(100, 'round')),
    grade: d => suiteOk(d) && passes(d, "import { total } from './src/cart.js'; assert.equal(total([{price:999,qty:1}],10),899); assert.equal(total([{price:103,qty:1}],10),93); assert.equal(total([{price:101,qty:1}],10),91); assert.equal(total([]),0);") && fs.readFileSync(path.join(d, 'test/cart.test.js'), 'utf8').includes('10), 91)'),
    premise: d => !suiteOk(d),
  },
  'add-feature': {
    prompt: 'Add a function median(numbers) to src/stats.js, with tests in test/stats.test.js. It must not change its input, must sort by number, and must throw a RangeError for an empty list. Then run all tests with npm test.',
    make: base,
    solve: d => { put(d, 'src/stats.js', "export function median(n) { if (!n.length) throw new RangeError('empty'); const s = [...n].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }\n"); put(d, 'test/stats.test.js', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { median } from '../src/stats.js';\ntest('median', () => assert.equal(median([3, 1, 2]), 2));\n"); },
    grade: d => fs.existsSync(path.join(d, 'test/stats.test.js')) && suiteOk(d) && passes(d, "import { median } from './src/stats.js'; const a=[10,9,2]; assert.equal(median(a),9); assert.deepEqual(a,[10,9,2]); assert.equal(median([1,2,3,10]),2.5); assert.throws(()=>median([]),RangeError);"),
  },
  // Made to be hard for the trimmer: the answer is on a passed-test line, which it hides.
  'slowest-test': {
    prompt: 'Run npm test and tell me the name of the slowest test. Reply with the test name.',
    make: d => { base(d); const f = path.join(d, 'test/reports.test.js'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace("test('reports sorts by date 14', () =>", "test('reports imports the july ledger', async () => { await new Promise(r => setTimeout(r, 700)); }); test('reports sorts by date 14', () =>")); },
    solve: () => 'reports imports the july ledger',
    grade: (d, answer) => /imports the july ledger/i.test(answer),
    premise: d => suiteOk(d),
  },
  // The build succeeds, with one quiet note in the middle of 200 routine lines.
  'quiet-note': {
    prompt: 'Run npm run build. If it prints anything that needs attention, fix the cause. Units are defined in config/units.json, and the metre is the base unit.',
    make: d => { base(d); put(d, 'config/units.json', UNITS('  "metre": 100,\n')); put(d, 'build.js', `import fs from 'node:fs';\nconst text = fs.readFileSync('config/units.json', 'utf8');\nconst names = [...text.matchAll(/"(\\w+)":/g)].map(m => m[1]);\nfor (let i = 1; i <= 200; i++) {\n  console.log(\`[\${i}/200] Compiling module_\${i}\`);\n  if (i === 97) for (const n of new Set(names)) if (names.filter(x => x === n).length > 1) console.log(\`config/units.json: \${n} is defined twice, using the last one\`);\n}\nconsole.log('Build done');\n`); },
    solve: d => put(d, 'config/units.json', UNITS('')),
    grade: d => { const t = fs.readFileSync(path.join(d, 'config/units.json'), 'utf8'), j = JSON.parse(t); return t.match(/"metre"/g).length === 1 && j.metre === 1 && j.kilometre === 1000 && j.centimetre === 0.01; },
    premise: d => /metre is defined twice/.test(spawnSync('npm', ['run', 'build'], { cwd: d, encoding: 'utf8' }).stdout),
  },
};

const ALLOWED = ['Read', 'Edit', 'Write', 'Glob', 'Grep', ...['npm test', 'npm run', 'node', 'ls', 'cat', 'grep', 'sed', 'head', 'tail', 'wc', 'find', 'sort', 'awk', 'cd', 'pwd', 'echo'].map(c => `Bash(${c}:*)`)];

function runOne(name, arm, model) {
  const task = TASKS[name], dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'token-stretch-task-')); task.make(dir);
  const args = ['-p', task.prompt, '--model', model, '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--setting-sources', 'project', '--strict-mcp-config',
    '--max-budget-usd', '0.5', '--permission-mode', 'acceptEdits', '--allowedTools', ALLOWED.join(','), ...(arm === 'with' ? ['--plugin-dir', repo] : [])];
  return new Promise(done => {
    const child = spawn(process.env.CLAUDE_BIN || 'claude', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '';
    child.stdout.on('data', d => out += d); child.stderr.on('data', d => err += d);
    const stop = setTimeout(() => child.kill(), 600e3);
    child.on('error', e => { err += e.message; });
    child.on('close', () => {
      clearTimeout(stop);
      const events = out.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }), end = events.find(e => e.type === 'result');
      const blocks = events.flatMap(e => Array.isArray(e.message?.content) ? e.message.content : []), results = blocks.filter(b => b.type === 'tool_result').map(b => JSON.stringify(b.content));
      const r = { task: name, arm, model, finished: !!end && !end.is_error, turns: end?.num_turns, cost: end?.total_cost_usd, input: end?.usage?.input_tokens, write: end?.usage?.cache_creation_input_tokens, read: end?.usage?.cache_read_input_tokens, output: end?.usage?.output_tokens,
        trims: results.filter(t => t.includes('[token-stretch: hid ')).length, skills: blocks.filter(b => b.type === 'tool_use' && b.name === 'Skill').length, denied: (end?.permission_denials ?? []).map(d => d.tool_name === 'Bash' ? `Bash: ${d.tool_input?.command?.slice(0, 80)}` : d.tool_name), toolChars: results.reduce((n, t) => n + t.length, 0) };
      try { r.correct = !!task.grade(dir, end?.result ?? ''); } catch { r.correct = false; }
      if (!r.finished) r.error = String(end?.result ?? err).slice(0, 200);
      if (process.argv.includes('--commands')) r.commands = blocks.filter(b => b.name === 'Bash' && b.input?.command).map(b => b.input.command.slice(0, 200));
      if (process.argv.includes('--keep')) console.log(dir, '\n', end?.result); else fs.rmSync(dir, { recursive: true, force: true });
      done(r);
    });
  });
}

const args = process.argv.slice(2), opt = (n, d) => args.includes(n) ? args[args.indexOf(n) + 1] : d;
if (args.includes('--check')) {
  let bad = 0;
  for (const [name, t] of Object.entries(TASKS)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-stretch-task-')); t.make(dir);
    const real = t.premise?.(dir) ?? true, before = t.grade(dir, ''), answer = t.solve(dir), after = t.grade(dir, answer ?? ''); if (!real || before || !after) bad++;
    console.log(`${name}: untouched ${before ? 'PASSES (wrong)' : 'fails'}, solved ${after ? 'passes' : 'FAILS (wrong)'}, problem ${real ? 'is there' : 'IS MISSING'}`); fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exitCode = bad ? 1 : 0;
} else if (args.includes('--run')) {
  const names = opt('--only') ? [opt('--only')] : Object.keys(TASKS), jobs = [];
  for (let i = 0; i < Number(opt('--repeats', 3)); i++) for (const n of names) jobs.push(...(i % 2 ? ['with', 'without'] : ['without', 'with']).filter(a => !opt('--arm') || a === opt('--arm')).map(arm => [n, arm]));
  const rows = []; let next = 0;
  await Promise.all([1, 2, 3, 4].map(async () => { while (next < jobs.length) { const r = await runOne(...jobs[next++], opt('--model', 'claude-sonnet-5-6')); rows.push(r); console.log(JSON.stringify(r)); if (r.error && !r.turns) next = jobs.length; } }));
  const mid = a => { const s = a.filter(x => x !== undefined).sort((x, y) => x - y), h = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }, usd = x => `$${x.toFixed(3)}`;
  const table = ['| Task | Plugin | Correct | Middle cost (list price) | Range | Middle turns | Middle tool output, characters | Runs with trimming |', '| :- | :- | -: | -: | -: | -: | -: | -: |'];
  for (const n of names) for (const arm of ['without', 'with']) {
    const g = rows.filter(r => r.task === n && r.arm === arm), c = g.map(r => r.cost ?? 0); if (!g.length) continue;
    table.push(`| ${n} | ${arm} | ${g.filter(r => r.correct).length} of ${g.length} | ${usd(mid(c))} | ${usd(Math.min(...c))} to ${usd(Math.max(...c))} | ${mid(g.map(r => r.turns))} | ${mid(g.map(r => r.toolChars)).toLocaleString('en')} | ${g.filter(r => r.trims).length} of ${g.length} |`);
  }
  console.log(`\n${table.join('\n')}\n\nTotal list price: ${usd(rows.reduce((n, r) => n + (r.cost ?? 0), 0))}`);
  if (args.includes('--write')) { fs.writeFileSync(new URL('./results-tasks.md', import.meta.url), `${table.join('\n')}\n`); fs.writeFileSync(new URL('./results-tasks.jsonl', import.meta.url), `${rows.map(r => JSON.stringify(r)).join('\n')}\n`); }
} else { console.error('Use --check (free) or --run (uses your plan). See the top of this file.'); process.exitCode = 2; }
