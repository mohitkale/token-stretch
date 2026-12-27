// Shortens long test, build, install and log output.
//
// The rule that keeps this safe: a line is hidden only when it matches a known
// "routine" pattern (a passing test, a download, a compile step) for a command
// we recognise, or when it repeats the line above it many times. Every other
// line is kept exactly as it was. We never try to guess which lines matter.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const MIN_CHARS = 4000;   // shorter output is left alone
export const MIN_SAVED = 0.25;   // leave it alone unless at least this share goes
const MIN_RUN = 3;               // hide only runs of at least this many lines
const HEAD = 3, TAIL = 10;       // always keep the first and last lines
const BEFORE = 3, AFTER = 10;    // always keep lines around a problem
const KEEP_DAYS = 7;             // how long saved full outputs stay on disk

// ---------- which commands do we recognise? ----------

const HARMLESS = new Set(['cd', 'echo', 'true', 'export', 'pwd', ':', 'set']);

// Splits a command into simple parts. Returns null for anything we do not fully
// understand (pipes, redirects to files, subshells, background jobs).
export function splitCommand(command) {
  const parts = [];
  let words = [], word = null, quote = null;
  const endWord = () => { if (word !== null) words.push(word); word = null; };
  const endPart = () => { endWord(); if (words.length) parts.push(words); words = []; };
  const src = command.trim().replace(/\s2>&1(?=\s|;|$)/g, ' ');
  for (let i = 0; i < src.length; i++) {
    const c = src[i], next = src[i + 1];
    if (quote) {
      if (c === quote) quote = null;
      else if (quote === '"' && (c === '`' || (c === '$' && next === '('))) return null;
      else word += c;
    } else if (c === '"' || c === "'") { quote = c; word ??= ''; }
    else if (c === '\\') { if (next === '\n') i++; else { word = (word ?? '') + (next ?? ''); i++; } }
    else if (c === '&' && next === '&') { endPart(); i++; }
    else if (c === '|' && next === '|') { endPart(); i++; }
    else if (c === ';' || c === '\n') endPart();
    else if ('|&<>`(){}'.includes(c) || (c === '$' && next === '(')) return null;
    else if (/\s/.test(c)) endWord();
    else word = (word ?? '') + c;
  }
  if (quote) return null;
  endPart();
  return parts;
}

const JS = ['js', 'tap', 'install', 'misc'], ALL = ['js', 'tap', 'py', 'rust', 'go', 'jvm', 'swift', 'native', 'install', 'misc'];

// Returns the pattern groups for one simple command, 'harmless', or null.
function classify(words) {
  let w = [...words];
  while (w.length && (/^\w+=/.test(w[0]) || ['env', 'time', 'command', 'npx', 'bunx', 'sudo'].includes(w[0]))) w.shift();
  if (['uv', 'poetry', 'pipenv', 'pdm', 'bundle'].includes(w[0]) && ['run', 'exec'].includes(w[1])) w = w.slice(2);
  if (!w.length) return 'harmless';
  const cmd = path.basename(w[0]).replace(/\.(exe|cmd|bat)$/i, ''), args = w.slice(1).filter(a => !a.startsWith('-'));
  const sub = args[0] ?? '';
  if (HARMLESS.has(cmd)) return 'harmless';
  if (/^(npm|pnpm|yarn|bun)$/.test(cmd)) {
    if (/^(ci|install|i|add)$/.test(sub) || (cmd === 'yarn' && !sub)) return ['install', 'misc'];
    if (/^(test|t|build|lint|typecheck|check)([:-]|$)/.test(sub)) return ALL;
    if (/^(run|run-script)$/.test(sub) && /(test|build|lint|check|compile|e2e|spec|ci)/i.test(args[1] ?? '')) return ALL;
    return null;
  }
  if (/^(jest|vitest|mocha|ava|tap|playwright|cypress|tsc|eslint|vite|webpack|next|turbo|nx)$/.test(cmd)) return JS;
  if (cmd === 'node') return w.includes('--test') ? JS : null;
  if (/^(pytest|py\.test|tox|nox)$/.test(cmd)) return ['py', 'install', 'misc'];
  if (/^(python|python3|python3\.\d+|py)$/.test(cmd)) {
    const m = w[w.indexOf('-m') + 1];
    if (w[1] !== '-m') return null;
    return /^(pytest|unittest)$/.test(m) ? ['py', 'misc'] : m === 'pip' ? ['install', 'misc'] : null;
  }
  if (/^(pip|pip3|uv|poetry)$/.test(cmd)) return /^(install|sync|pip)$/.test(sub) ? ['install', 'misc'] : null;
  if (cmd === 'cargo') return /^(test|t|build|b|check|clippy|nextest)$/.test(sub) ? ['rust', 'misc'] : null;
  if (cmd === 'go') return /^(test|build|vet)$/.test(sub) ? ['go', 'misc'] : null;
  if (/^(mvn|mvnw|gradle|gradlew)$/.test(cmd)) return ['jvm', 'misc'];
  if (cmd === 'swift') return /^(build|test)$/.test(sub) ? ['swift', 'native', 'misc'] : null;
  if (cmd === 'xcodebuild') return ['swift', 'misc'];
  if (/^(make|gmake|ninja|just)$/.test(cmd)) return ALL;
  if (cmd === 'cmake' && w.includes('--build')) return ['native', 'misc'];
  if (cmd === 'docker' || cmd === 'podman') {
    if (sub === 'build' || (sub === 'buildx' && args[1] === 'build') || (sub === 'compose' && args[1] === 'build')) return ALL;
    return sub === 'logs' || (sub === 'compose' && args[1] === 'logs') ? ['misc'] : null;
  }
  if (cmd === 'kubectl') return sub === 'logs' ? ['misc'] : null;
  if (cmd === 'journalctl') return ['misc'];
  return null;
}

// Every part of the command must be understood, and at least one recognised.
export function recognise(command) {
  if (typeof command !== 'string') return null;
  const parts = splitCommand(command);
  if (!parts?.length) return null;
  const groups = new Set();
  for (const p of parts) {
    const g = classify(p);
    if (g === null) return null;
    if (g !== 'harmless') g.forEach(x => groups.add(x));
  }
  return groups.size ? [...groups] : null;
}

// ---------- which lines are routine? ----------

const SECS = String.raw`\(?[\d.,]+ ?(ms|s|m|sec|seconds)\)?`;
const ROUTINE = {
  js: [
    new RegExp(String.raw`^[✓✔√] \S.*$`),                                   // passing test (Jest, Vitest, Mocha, Playwright, node)
    new RegExp(String.raw`^PASS +\S+( ${SECS})?$`),                          // passing Jest file
    /^[\w./@()[\]-]+ *\| +100 \| +100 \| +100 \| +100 \|$/,                  // fully covered file
  ],
  tap: [/^ok \d+ - \S.*$/, /^(---|\.\.\.)$/, /^duration_ms: [\d.]+$/, /^type: '(test|suite)'$/],
  py: [
    /^\S+::\S.* PASSED( +\[ *\d+%\])?$/, /^\[gw\d+\] \[ *\d+%\] PASSED \S.*$/, // pytest -v, xdist
    /^(\S+\.py )?\.+( +\[ *\d+%\])?$/,                                        // pytest dots, only if all pass
    /^test\w* \([\w.]+\)( \.\.\.)? ok$/,                                      // unittest -v
  ],
  rust: [/^(Compiling|Checking|Downloading|Downloaded|Fresh) \S+ v\d\S*( \(\S+\))?$/, /^test \S.* \.\.\. ok$/],
  go: [/^--- PASS: \S+ \([\d.]+s\)$/, /^ok\s+\S+\s+([\d.]+s|\(cached\))$/, /^\?\s+\S+\s+\[no test files\]$/],
  jvm: [
    /^> Task \S+ (UP-TO-DATE|NO-SOURCE|FROM-CACHE)$/, /^\S.* > \S.* PASSED$/,
    /^(\[INFO\] )?(Downloading|Downloaded) from \S+: \S+( \([^)]*\))?$/, /^Progress \(\d+\): .*$/,
    /^\[INFO\] Tests run: \d+, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: \S+ s( --? in \S+)?$/,
    /^Passed \S.* \[[<\d., ]+m?s\]$/,                                         // dotnet test
  ],
  swift: [/^Test [Cc]ase '.*' passed \([\d.]+ seconds\)\.?$/, /^\[\d+\/\d+\] (Compiling|Emitting module|Wrapping|Merging module) \S.*$/, /^✔ Test .* passed after [\d.]+ seconds\.$/],
  native: [/^\[ *\d+(%|\/\d+)\] (Building|Compiling|Linking|Built|Generating|Copying) \S.*$/],
  install: [
    /^npm http fetch \w+ (200|304) https?:\S+ \d+m?s( \([\w ]+\))?$/, /^npm http cache \S+ \d+m?s( \([\w ]+\))?$/, /^Progress: resolved \d+, reused \d+, downloaded \d+, added \d+.*$/,
    /^(Collecting|Using cached|Downloading|Requirement already satisfied:) ?\S.*$/,
    /^(Get|Hit):\d+ https?:\/\/\S+ .*$/, /^(Selecting previously unselected package|Preparing to unpack|Unpacking|Setting up) \S.*$/,
    /^sha256:[0-9a-f]+ [\d.]+[kMG]?B \/ [\d.]+[kMG]?B.*$/,                    // docker layer download
  ],
  misc: [/^(?=.*\d%)[\s|[\]#=>.█▉▊▋▌▍▎▏━╸╺░▒▓-]*\d{1,3}(\.\d+)?%[\s|[\]#=>.█▉▊▋▌▍▎▏━╸╺░▒▓-]*([\d.]+ ?[kKMG]?i?B?(\/s|ps)?|\/|eta|ETA|\d+:\d+|\s)*$/], // bare progress bar
};
// Headings are hidden only when the line after them is routine too, so the
// name of a failing test, or of a step that printed something, always stays.
const HEADING = {
  go: [/^=== (RUN|PAUSE|CONT|NAME) +\S+$/], tap: [/^# Subtest: .*$/], swift: [/^Test [Cc]ase '.*' started\.?$/, /^◇ Test .* started\.$/],
  jvm: [/^> Task \S+$/, /^\[INFO\] Running \S+$/],
};

// Anything that smells like trouble. Deliberately far too broad: a false match
// only costs a few characters, a missed one could hide a problem.
const TROUBLE = /err(or|no|s\b|:)|fail|fatal|panic|exception|traceback|warn|not ok|[✗✘✕×✖❌❯⚠]|abort|kill|crash|core dump|segfault|sigsegv|sigabrt|signal|denied|refused|reject|forbidden|unauthori[sz]ed|time[d]?[ -]?out|can(no|')t|could ?n[o']t|unable|undefined|unresolved|unreachable|missing|not found|no such|invalid|illegal|unexpected|expected|assert|critical|severe|alert|emerg|skip|todo|flak|retr(y|ie)|xpass|xfail|deprecat|vulnerab|conflict|mismatch|leak|corrupt|overflow|out of memory|\boom\b|exit (code|status)|exited|non-?zero|broken|unstable|unhandled|uncaught|\bbad\b|\bbug\b|slow|race|dirty|stale|diverg/i;
const ZERO = /\b(0 (errors?|failures?|failed|warnings?|skipped)|(errors?|failures?|failed|warnings?|skipped): 0)\b/gi;
const PARTIAL = /(?<![\w./-])(\d+)\s*(?:of|\/)\s*(\d+)(?![\w./-])/; // "3 of 5 passed" is not a pass

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g;
const plain = line => line.replace(ANSI, '').replace(/^#\d+ [\d.]+ /, '').trim();
const looksLikeTrouble = text => TROUBLE.test(text.replace(ZERO, ''));
const stamp = /^[[(]?(\d{4}-\d\d-\d\d[T ])?\d\d:\d\d:\d\d([.,]\d+)?(Z|[+-]\d\d:?\d\d)?[\])]?\s*/;

// Marks each line 'routine', 'heading', 'blank', 'trouble' or 'other'.
function label(lines, groups) {
  const routine = groups.flatMap(g => ROUTINE[g] ?? []), heading = groups.flatMap(g => HEADING[g] ?? []);
  return lines.map(line => {
    if (line.length > 400) return 'other';
    const text = plain(line);
    if (!text) return 'blank';
    const bad = looksLikeTrouble(text);
    if (heading.some(r => r.test(text))) return bad ? 'other' : 'heading';
    if (routine.some(r => r.test(text))) {
      const m = PARTIAL.exec(text.replace(/^\[ *\d+\/\d+\]/, ''));
      const partial = m && !/[kMG]?B/.test(text) && m[1] !== m[2];
      return bad || partial ? 'other' : 'routine';
    }
    return bad ? 'trouble' : 'other';
  });
}

// Returns { text, hidden, repeated, total }. Kept lines are never altered.
export function trimLines(text, groups) {
  const lines = text.split(/\r\n|\n|\r/), n = lines.length;
  const kind = label(lines, groups);
  const drop = kind.map(k => k === 'routine');
  // A heading goes only if what follows it goes; a blank only between hidden lines.
  for (let i = n - 2; i >= 0; i--) if (kind[i] === 'heading') drop[i] = drop[i + 1];
  for (let i = 1; i < n - 1; i++) if (kind[i] === 'blank' && drop[i - 1]) {
    let j = i; while (j < n && kind[j] === 'blank') j++;
    if (drop[j]) for (let k = i; k < j; k++) drop[k] = true;
    i = j;
  }
  // Runs of the same line (ignoring a leading clock time) become one line.
  const same = new Array(n).fill(false);
  for (let i = 0; i < n;) {
    const key = plain(lines[i]).replace(stamp, '');
    let j = i + 1;
    if (key && kind[i] === 'other') while (j < n && plain(lines[j]).replace(stamp, '') === key) j++;
    if (j - i > MIN_RUN) for (let k = i + 1; k < j; k++) if (!drop[k]) same[k] = drop[k] = true;
    i = j;
  }
  for (let i = 0; i < n; i++) if (kind[i] === 'trouble')
    for (let j = Math.max(0, i - BEFORE); j <= Math.min(n - 1, i + AFTER); j++) drop[j] = false;
  for (let i = 0; i < n; i++) if (i < HEAD || i >= n - TAIL) drop[i] = false;

  const out = []; let hidden = 0, repeated = 0;
  for (let i = 0; i < n;) {
    if (!drop[i]) { out.push(lines[i++]); continue; }
    let j = i; while (j < n && drop[j] && same[j] === same[i]) j++;
    if (j - i < MIN_RUN) out.push(...lines.slice(i, j));
    else if (same[i]) { out.push(`[line above repeated ${j - i} more times]`); repeated += j - i; }
    else { out.push(`[${j - i} routine lines hidden]`); hidden += j - i; }
    i = j;
  }
  return { text: out.join('\n'), hidden, repeated, total: n };
}

// ---------- the full copy ----------

export function saveDir() {
  return path.join(process.env.CLAUDE_PLUGIN_DATA || path.join(os.tmpdir(), `token-stretch-${process.getuid?.() ?? 'user'}`), 'full-output');
}

export function saveFull(text, dir = saveDir()) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const info = fs.lstatSync(dir);
  if (!info.isDirectory() || (process.getuid && info.uid !== process.getuid())) throw new Error('unsafe folder');
  for (const f of fs.readdirSync(dir)) { // tidy up our own old copies only
    if (!/^\d{8}-\d{6}-[0-9a-f]{8}\.log$/.test(f)) continue;
    const p = path.join(dir, f);
    try { if (Date.now() - fs.statSync(p).mtimeMs > KEEP_DAYS * 864e5) fs.unlinkSync(p); } catch { /* leave it */ }
  }
  const t = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const file = path.join(dir, `${t}-${crypto.randomBytes(4).toString('hex')}.log`);
  fs.writeFileSync(file, text, { mode: 0o600, flag: 'wx' });
  return file;
}

export function note(r, file) {
  const bits = [r.hidden && `${r.hidden} routine lines (passed tests, downloads, build steps)`, r.repeated && `${r.repeated} repeated lines`].filter(Boolean);
  return `[token-stretch: hid ${bits.join(' and ')} of ${r.total}. All other lines are unchanged. Full output: ${file}]`;
}

// Returns null when the output should be left exactly as it is.
export function trim(command, text, save = saveFull) {
  if (typeof text !== 'string' || text.length < MIN_CHARS) return null;
  const groups = recognise(command);
  if (!groups) return null;
  const r = trimLines(text, groups);
  if (!r.hidden && !r.repeated) return null;
  if (r.text.length + 250 > text.length * (1 - MIN_SAVED)) return null;
  const file = save(text); // throws if the full copy cannot be saved: no copy, no trimming
  return { ...r, file, text: `${r.text.replace(/\n+$/, '')}\n${note(r, file)}` };
}
