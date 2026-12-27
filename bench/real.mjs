// Runs real test tools on throwaway projects through the wrapper, with one
// failing test at the start, middle or end. Checks the exit code, and that
// every line about the failure is still there.
//   node bench/real.mjs [--swift] [--write]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const wrapper = fileURLToPath(new URL('../skills/work-within-usage-limits/scripts/trim-output.mjs', import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'token-stretch-real-'));
const names = ['returns total', 'sorts by date', 'handles empty list', 'rejects invalid input', 'keeps order', 'formats price'];
const N = 150, python = process.env.PYTHON ?? 'python3';
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const bad = { none: -1, start: 0, middle: N / 2, end: N - 1 };

const js = b => `import test from 'node:test'; import a from 'node:assert';\n${Array.from({ length: N }, (_, i) => `test('${names[i % 6]} ${i}',()=>a.equal(${i === b ? 98765432 : i},${i}));`).join('\n')}\n`;
const py = b => `import unittest\nclass T(unittest.TestCase):\n${Array.from({ length: N }, (_, i) => `  def test_${String(i).padStart(3, '0')}_${names[i % 6].replace(/ /g, '_')}(self): self.assertEqual(${i === b ? 98765432 : i},${i})`).join('\n')}\n`;
const swift = b => `import XCTest\n@testable import Shop\nfinal class T:XCTestCase{\n${Array.from({ length: N }, (_, i) => ` func test${String(i).padStart(3, '0')}(){XCTAssertEqual(plus(${i === b ? 98765432 : i},1),${i + 1})}`).join('\n')}\n}\n`;

const tools = [
  { name: 'node --test (spec)', file: 'a.test.mjs', src: js, cmd: ['node', '--test', '--test-reporter=spec'], tell: /98765432|✖|AssertionError|^ℹ fail/ },
  { name: 'node --test (tap)', file: 'a.test.mjs', src: js, cmd: ['node', '--test', '--test-reporter=tap'], tell: /98765432|^not ok|failureType|^# fail/ },
  { name: 'python unittest -v', file: 'test_a.py', src: py, cmd: [python, '-m', 'unittest', '-v'], tell: /98765432|FAIL|AssertionError|Traceback/ },
];
if (process.argv.includes('--swift')) tools.push({ name: 'swift test', file: 'Tests/ShopTests/T.swift', src: swift, cmd: ['swift', 'test'], tell: /98765433|error:|failed/, where: ['none', 'middle'],
  extra: d => { write(`${d}/Package.swift`, '// swift-tools-version:5.5\nimport PackageDescription\nlet package=Package(name:"Shop",targets:[.target(name:"Shop"),.testTarget(name:"ShopTests",dependencies:["Shop"])])\n'); write(`${d}/Sources/Shop/S.swift`, 'public func plus(_ a:Int,_ b:Int)->Int{a+b}\n'); } });

const out = ['| Real tool | Failing test at | Exit code (tool / wrapper) | Characters before | After | Hidden | Failure lines kept |', '| :- | :- | -: | -: | -: | -: | -: |'];
let lost = 0;
for (const t of tools) for (const where of t.where ?? Object.keys(bad)) {
  const dir = path.join(root, t.name.replace(/\W+/g, '-'), where), data = path.join(dir, '.data');
  write(path.join(dir, t.file), t.src(bad[where])); t.extra?.(dir);
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: data }; delete env.NODE_TEST_CONTEXT;
  const plain = spawnSync(t.cmd[0], t.cmd.slice(1), { cwd: dir, env }).status;
  const r = spawnSync('node', [wrapper, '--', ...t.cmd], { cwd: dir, env, encoding: 'utf8' });
  const saved = fs.existsSync(`${data}/full-output`) ? fs.readdirSync(`${data}/full-output`) : [];
  const full = saved.length ? fs.readFileSync(`${data}/full-output/${saved[0]}`, 'utf8') : r.stdout;
  const want = where === 'none' ? [] : full.split('\n').filter(l => t.tell.test(l)), got = r.stdout.split('\n');
  const missing = want.filter(l => !got.includes(l)), kept = want.length - missing.length;
  for (const l of missing) console.log(`LOST (${t.name}, ${where}): ${l}`);
  if (kept !== want.length || plain !== r.status || (where !== 'none' && !want.length)) lost++;
  out.push(`| ${t.name} | ${where} | ${plain} / ${r.status} | ${full.length.toLocaleString('en')} | ${r.stdout.length.toLocaleString('en')} | ${Math.round((1 - r.stdout.length / full.length) * 100)}% | ${where === 'none' ? '-' : `${kept} of ${want.length}`} |`);
}
fs.rmSync(root, { recursive: true, force: true });
console.log(out.join('\n'), lost ? `\n\n${lost} PROBLEM(S)` : '\n\nNo failure line was lost and every exit code matched.');
if (process.argv.includes('--write')) fs.writeFileSync(new URL('./results-real.md', import.meta.url), `${out.join('\n')}\n\n${lost ? `${lost} problem(s)` : 'No failure line was lost and every exit code matched.'}\n`);
process.exitCode = lost ? 1 : 0;
