// Plants failures at the start, middle and end of each output and checks that
// every planted line is still there, in order and unchanged.
//   node bench/survival.mjs [--write]
import fs from 'node:fs';
import { FORMATS, ANYWHERE, rng } from './formats.mjs';
import { recognise, trimLines, trim, MIN_CHARS } from '../skills/work-within-usage-limits/scripts/trim-core.mjs';

const has = (out, want) => { // consecutive, exact
  for (let i = 0; i + want.length <= out.length; i++) if (want.every((l, k) => out[i + k] === l)) return true;
  return false;
};
// The example filter in Claude Code's own docs keeps the last 100 lines.
const tail100 = text => text.split('\n').slice(-100);

export function run() {
  const rows = [], misses = [];
  for (const [name, f] of Object.entries(FORMATS)) {
    const clean = f.make(rng(7)), groups = recognise(f.command), text = clean.join('\n');
    const t = trim(f.command, text, () => '/saved/full-output.log');
    const row = { name, command: f.command, lines: clean.length, chars: text.length, charsAfter: t ? t.text.length : text.length, planted: 0, survived: 0, tailSurvived: 0 };
    const spots = { start: 0, 'near start': 12, 'a quarter in': Math.floor(clean.length / 4), middle: Math.floor(clean.length / 2), 'three quarters in': Math.floor(clean.length * 0.75), end: clean.length };
    for (const fail of [...f.fails, ...ANYWHERE]) for (const [where, at] of Object.entries(spots)) {
      const lines = [...clean.slice(0, at), ...fail, ...clean.slice(at)];
      const out = trimLines(lines.join('\n'), groups).text.split('\n');
      row.planted++;
      if (has(out, fail)) row.survived++; else misses.push({ name, where, fail });
      if (has(tail100(lines.join('\n')), fail)) row.tailSurvived++;
    }
    rows.push(row);
  }
  return { rows, misses };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { rows, misses } = run(), pct = (a, b) => `${Math.round((1 - a / b) * 100)}%`;
  const out = ['| Output (synthetic) | Characters before | After | Hidden | Planted failures kept | Kept by `tail -n 100` |', '| :- | -: | -: | -: | -: | -: |',
    ...rows.map(r => `| ${r.name} (\`${r.command}\`) | ${r.chars.toLocaleString('en')} | ${r.charsAfter.toLocaleString('en')} | ${pct(r.charsAfter, r.chars)} | ${r.survived} of ${r.planted} | ${r.tailSurvived} of ${r.planted} |`)];
  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  out.push(`| **All** | ${sum('chars').toLocaleString('en')} | ${sum('charsAfter').toLocaleString('en')} | ${pct(sum('charsAfter'), sum('chars'))} | ${sum('survived')} of ${sum('planted')} | ${sum('tailSurvived')} of ${sum('planted')} |`);
  console.log(out.join('\n'));
  console.log(misses.length ? `\nMISSED:\n${misses.map(m => JSON.stringify(m)).join('\n')}` : '\nNo planted failure was lost.');
  if (process.argv.includes('--write')) fs.writeFileSync(new URL('./results-survival.md', import.meta.url), `${out.join('\n')}\n\n${misses.length ? `Lost: ${misses.length}` : 'No planted failure was lost.'}\n\nOutputs shorter than ${MIN_CHARS.toLocaleString('en')} characters are never touched.\n`);
  process.exitCode = misses.length ? 1 : 0;
}
