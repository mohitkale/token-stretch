#!/usr/bin/env node
// Finds what is using up a Claude Code or Codex plan, from the logs already on
// this computer. Read-only. Prints sizes and counts only: never prompts, code,
// commands or file contents. File names appear only with --names.
//   node waste-report.mjs [--days 7] [--agent claude|codex] [--project <folder>]
//                         [--names] [--json] [--html <file>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { trim } from './trim-core.mjs';

const CHARS_PER_TOKEN = 4;        // a common rule of thumb, used only where logs give no token count
const LONG = 100_000;             // context beyond this counts as "long session"
const BIG = 4000;                 // characters; smaller command output is ignored
const tok = chars => Math.round(chars / CHARS_PER_TOKEN);

// List prices (USD per million input tokens) and what a cache read costs next to
// them, from platform.claude.com/docs/en/about-claude/pricing on 2026-12-27.
// Used only to weigh token types against each other. Output is 5x input on all.
const MODELS = [
  [/fable-5-2|mythos-5-2/, 8, 0.025], [/fable-5-1|mythos-5-1/, 10, 0.025], [/fable|mythos/, 10, 0.1],
  [/opus-5-[56]/, 4, 0.05], [/opus-(5|4-[5-8])/, 5, 0.1], [/opus/, 15, 0.1],
  [/sonnet-5-[56]/, 2, 0.05], [/sonnet-5/, 2, 0.1], [/sonnet/, 3, 0.1],
  [/haiku-5-5/, 0.1, 0.1], [/haiku/, 1, 0.1],
];
function rate(model, context) {
  const m = MODELS.find(([re]) => re.test(model ?? ''));
  if (!m) return { base: 3, read: 0.1, out: 5 };
  return { base: m[1] === 0.1 && context > 100_000 ? 0.5 : m[1], read: m[2], out: 5 };
}

// ---------- reading logs ----------

function* walk(dir) {
  let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile() && e.name.endsWith('.jsonl')) yield p;
  }
}
async function eachLine(file, wanted, fn) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!wanted.some(w => line.includes(w))) continue;
    let o; try { o = JSON.parse(line); } catch { continue; } // half-written last line
    try { fn(o); } catch { /* unknown shape: skip this line */ }
  }
}
const textLength = c => typeof c === 'string' ? c.length : Array.isArray(c) ? c.reduce((n, b) => n + (b?.text?.length ?? 0), 0) : 0;
const textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => b?.text ?? '').join('') : '';

// Only well-known program names are ever shown; anything else is "other".
const KNOWN = new Set(('git gh npm npx pnpm yarn bun node deno python python3 pip pytest uv cargo go make cmake docker kubectl terraform aws gcloud mvn gradle gradlew ' +
  'swift xcodebuild ruby rails bundle php composer dotnet java curl wget jq grep rg find ls cat head tail sed awk diff tree wc psql mysql sqlite3 jest vitest tsc eslint').split(' '));
function program(command) {
  const words = String(command ?? '').trim().replace(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/, '').split(/\s+/);
  while (/^\w+=/.test(words[0] ?? '')) words.shift();
  const p = path.basename(words[0] ?? '');
  return KNOWN.has(p) ? p : 'other';
}

// A session is a list of steps: { request } | { result } | { compact }.
async function readClaude(home, since, seen) {
  const sessions = [];
  for (const file of walk(path.join(home, 'projects'))) {
    if (fs.statSync(file).mtimeMs < since) continue;
    const s = { sub: file.includes(`${path.sep}subagents${path.sep}`), steps: [] }, byId = new Map(), calls = new Map();
    await eachLine(file, ['"type":"assistant"', '"type":"user"', '"compact_boundary"'], o => {
      if (o.type === 'system' && o.subtype === 'compact_boundary') { s.steps.push({ compact: true }); return; }
      const m = o.message;
      if (o.type === 'assistant' && m?.usage) {
        for (const b of m.content ?? []) if (b.type === 'tool_use') calls.set(b.id, b);
        if (m.model === '<synthetic>') return;
        const u = m.usage, c = u.cache_creation ?? {}, long = c.ephemeral_1h_input_tokens ?? 0;
        let r = byId.get(m.id);
        if (!r) {
          if (seen.has(m.id)) return; // copied from another session file
          seen.add(m.id);
          r = { time: Date.parse(o.timestamp), model: m.model, input: 0, write: 0, write1h: 0, read: 0, output: 0 };
          byId.set(m.id, r); s.steps.push({ request: r });
        }
        r.input = Math.max(r.input, u.input_tokens ?? 0); r.write = Math.max(r.write, u.cache_creation_input_tokens ?? 0);
        r.write1h = Math.max(r.write1h, long); r.read = Math.max(r.read, u.cache_read_input_tokens ?? 0); r.output = Math.max(r.output, u.output_tokens ?? 0);
      }
      if (o.type === 'user' && Array.isArray(m?.content)) for (const b of m.content) {
        if (b.type !== 'tool_result') continue;
        const call = calls.get(b.tool_use_id); if (!call) continue;
        const i = call.input ?? {}, chars = textLength(b.content), r = { tool: call.name, chars };
        if (call.name === 'Bash') {
          const text = textOf(b.content);
          r.program = program(i.command);
          r.trimmed = /\[token-stretch: hid \d+ [^\n]* Full output: [^\n]*\]\s*$/.test(text);
          if (!b.is_error && !text.startsWith('<persisted-output>')) r.couldTrim = chars - (trim(i.command, text, () => 'x'.repeat(90))?.text.length ?? chars);
        } else if (call.name === 'Read') r.key = `${i.file_path}|${i.offset ?? ''}|${i.limit ?? ''}|${i.pages ?? ''}`;
        else if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(call.name)) r.edited = i.file_path ?? i.notebook_path;
        s.steps.push({ result: r });
      }
    });
    sessions.push(s);
  }
  return sessions;
}

async function readCodex(home, since) {
  const sessions = [];
  for (const file of walk(path.join(home, 'sessions'))) {
    if (fs.statSync(file).mtimeMs < since) continue;
    const s = { sub: false, steps: [] }, calls = new Map(); let model, start = 0, last = '';
    await eachLine(file, ['"session_meta"', '"turn_context"', '"token_count"', '_call', '"compacted"'], o => {
      const p = o.payload ?? {};
      if (o.type === 'session_meta') { s.sub ||= !!p.source?.subagent; start = Math.max(start, p.subagent_history_start_ordinal ?? 0); return; }
      if (o.ordinal !== undefined && o.ordinal < start) return; // history copied from the parent
      if (o.type === 'turn_context') model = p.model;
      else if (o.type === 'compacted') s.steps.push({ compact: true });
      else if (p.type === 'token_count' && p.info?.last_token_usage) {
        const key = JSON.stringify(p.info.total_token_usage); if (key === last) return; last = key;
        const u = p.info.last_token_usage, write = u.cache_write_input_tokens ?? 0, read = u.cached_input_tokens ?? 0;
        s.steps.push({ request: { time: Date.parse(o.timestamp), model, codex: true, input: Math.max(0, u.input_tokens - read - write), write, write1h: 0, read, output: u.output_tokens ?? 0 } });
      } else if (/^(function|custom_tool)_call$/.test(p.type)) {
        let cmd; try { const a = JSON.parse(p.arguments); cmd = a.cmd ?? a.command; } catch { /* free-form */ }
        calls.set(p.call_id, Array.isArray(cmd) ? cmd.at(-1) : cmd);
      } else if (/^(function|custom_tool)_call_output$/.test(p.type)) {
        const cmd = calls.get(p.call_id);
        s.steps.push({ result: { tool: 'Bash', program: program(cmd), chars: textLength(p.output) } });
      }
    });
    sessions.push(s);
  }
  return sessions;
}

// ---------- working out the causes ----------

// Codex weights follow the GPT-6.2 credit rates in OpenAI's pricing page: cached input costs a
// twentieth of new input, output five times as much, and cache writes nothing extra.
const weights = r => {
  const p = r.codex ? { base: 1, read: 0.05, out: 5 } : rate(r.model, r.input + r.write + r.read);
  return { read: p.base * p.read, write5m: p.base * (r.codex ? 1 : 1.25), write1h: p.base * 2, input: p.base, out: p.base * p.out };
};
const context = r => r.input + r.write + r.read;

export function analyse(sessions, since) {
  const t = { sessions: 0, requests: 0, total: 0, input: 0, write: 0, read: 0, output: 0, sub: 0, floors: [], unknownModels: false,
    startup: 0, long: 0, longRequests: 0, biggest: 0, miss: 0, missCount: 0, missTokens: 0, missWhy: { break: 0, model: 0, other: 0 },
    bash: 0, commands: 0, commandCount: 0, commandTokens: 0, programs: {}, repeats: 0, repeatCount: 0, repeatTokens: 0, repeatFiles: {},
    other: 0, otherTokens: 0, couldTrim: 0, couldTrimTokens: 0, couldTrimCount: 0, alreadyTrimmed: 0, compactions: 0 };
  for (const s of sessions) {
    const steps = s.steps, reqs = []; // position, request, weights, stretch (between compactions)
    let stretch = 0;
    steps.forEach((x, i) => { if (x.compact) stretch++; if (x.request) reqs.push({ i, r: x.request, w: weights(x.request), stretch }); });
    const live = reqs.filter(q => q.r.time >= since);
    if (!live.length) continue;
    const floor = Math.min(...live.map(q => context(q.r))); // carried by every request
    if (!s.sub) { t.sessions++; t.floors.push(floor); }
    const carried = new Array(reqs.length + 1).fill(0); // cost of re-reading one token from request k to the end of its stretch
    for (let k = reqs.length - 1; k >= 0; k--) carried[k] = (reqs[k].r.time >= since ? reqs[k].w.read : 0) + (reqs[k + 1]?.stretch === reqs[k].stretch ? carried[k + 1] : 0);
    reqs.forEach((q, k) => {
      const { r, w } = q; if (r.time < since) return;
      const c = context(r), cost = r.input * w.input + r.read * w.read + (r.write - r.write1h) * w.write5m + r.write1h * w.write1h + r.output * w.out;
      t.requests++; t.total += cost; t.output += r.output * w.out; t.read += r.read * w.read; t.input += r.input * w.input;
      t.write += (r.write - r.write1h) * w.write5m + r.write1h * w.write1h;
      if (s.sub) t.sub += cost; t.biggest = Math.max(t.biggest, c);
      if (!r.codex && !MODELS.some(([re]) => re.test(r.model ?? ''))) t.unknownModels = true;
      if (c > LONG) { t.long += (c - LONG) * w.read; t.longRequests++; }
      const prev = reqs[k - 1];
      if (!s.sub) t.startup += floor * w.read;
      if (prev && prev.stretch === q.stretch && context(prev.r) > 20_000 && r.read < context(prev.r) / 2) {
        const again = Math.min(r.write + r.input, context(prev.r)) - r.read, price = r.write1h ? w.write1h : r.write ? w.write5m : w.input;
        if (again > 0) {
          t.missCount++; t.missTokens += again; t.miss += again * (price - w.read);
          const ttl = prev.r.write1h || r.write1h ? 3600e3 : 300e3;
          t.missWhy[r.model !== prev.r.model ? 'model' : r.time - prev.r.time > ttl ? 'break' : 'other']++;
        }
      }
    });
    const readBefore = new Map(); let k = 0;
    for (let i = 0; i < steps.length; i++) {
      if (steps[i].request) { k++; continue; }
      if (steps[i].compact) { readBefore.clear(); t.compactions++; continue; }
      const x = steps[i].result, next = reqs[k]; // the request that first carries this result
      if (x.edited) for (const key of readBefore.keys()) if (key.startsWith(`${x.edited}|`)) readBefore.delete(key);
      if (!next || next.r.time < since) { if (x.key) readBefore.set(x.key, true); continue; }
      const each = (next.r.write1h ? next.w.write1h : next.r.write ? next.w.write5m : next.w.input) + (reqs[k + 1]?.stretch === next.stretch ? carried[k + 1] : 0);
      const cost = tok(x.chars) * each;
      if (x.key) {
        if (readBefore.has(x.key)) {
          t.repeats += cost; t.repeatCount++; t.repeatTokens += tok(x.chars);
          const f = x.key.split('|')[0]; t.repeatFiles[f] = (t.repeatFiles[f] ?? 0) + 1;
        }
        readBefore.set(x.key, true);
      } else if (x.tool === 'Bash') {
        t.bash++;
        if (x.trimmed) t.alreadyTrimmed++;
        if (x.couldTrim > 0) { t.couldTrim += tok(x.couldTrim) * each; t.couldTrimTokens += tok(x.couldTrim); t.couldTrimCount++; }
        if (x.chars >= BIG) {
          t.commands += cost; t.commandCount++; t.commandTokens += tok(x.chars);
          t.programs[x.program] = (t.programs[x.program] ?? 0) + tok(x.chars);
        }
      } else if (x.chars >= BIG) { t.other += cost; t.otherTokens += tok(x.chars); }
    }
  }
  return t;
}

// ---------- what loads at the start of every session ----------

const size = f => { try { return fs.statSync(f).isFile() ? fs.readFileSync(f, 'utf8') : null; } catch { return null; } };
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const dirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory() || e.isSymbolicLink()).map(e => path.join(d, e.name)); } catch { return []; } };
function withImports(file, depth = 0, seen = new Set()) {
  const text = seen.has(file) ? null : size(file); if (text === null) return 0;
  seen.add(file); let n = text.length;
  if (depth < 4) for (const m of text.replace(/```[\s\S]*?```|`[^`]*`/g, '').matchAll(/(?:^|\s)@([\w./~-]+\.\w+)/g))
    n += withImports(path.resolve(path.dirname(file), m[1].replace(/^~(?=\/)/, os.homedir())), depth + 1, seen);
  return n;
}
function skillsIn(folders) {
  let count = 0, chars = 0;
  for (const d of folders) {
    const text = size(path.join(d, 'SKILL.md')); if (!text) continue;
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    if (/^disable-model-invocation:\s*true/m.test(front)) continue;
    count++; chars += Math.min(1536, /^description:\s*([\s\S]*?)(?=\n[\w-]+:|$(?![\s\S]))/m.exec(front)?.[1].length ?? 0) + path.basename(d).length;
  }
  return { count, chars };
}
function parents(dir) { const out = []; for (let d = path.resolve(dir); ; d = path.dirname(d)) { out.unshift(d); if (d === path.dirname(d)) return out; } }

export function setup(agent, home, project) {
  const files = [];
  const add = (label, chars) => { if (chars) files.push({ label, tokens: tok(chars) }); };
  let skills, servers = 0, plugins = 0;
  if (agent === 'claude') {
    add('your own CLAUDE.md', withImports(path.join(home, 'CLAUDE.md')));
    const inProject = parents(project).filter(d => path.resolve(d) !== path.dirname(path.resolve(home)));
    add('project CLAUDE.md files', inProject.flatMap(d => [`${d}/CLAUDE.md`, `${d}/.claude/CLAUDE.md`, `${d}/CLAUDE.local.md`]).reduce((n, f) => n + withImports(f), 0));
    const rules = [path.join(home, 'rules'), path.join(project, '.claude/rules')].flatMap(d => { try { return fs.readdirSync(d, { recursive: true }).filter(f => f.endsWith('.md')).map(f => size(path.join(d, f)) ?? ''); } catch { return []; } });
    add('rules that always load', rules.filter(r => !/^---[\s\S]*?\npaths:/.test(r)).reduce((n, r) => n + r.length, 0));
    const slug = path.resolve(project).replace(/[^a-zA-Z0-9]/g, '-');
    add('memory index', Math.min(25_000, size(path.join(home, 'projects', slug, 'memory/MEMORY.md'))?.split('\n').slice(0, 200).join('\n').length ?? 0));
    const on = { ...json(path.join(home, 'settings.json')).enabledPlugins, ...json(path.join(project, '.claude/settings.json')).enabledPlugins };
    const installed = json(path.join(home, 'plugins/installed_plugins.json')).plugins ?? {};
    const roots = Object.keys(on).filter(k => on[k]).map(k => [].concat(installed[k] ?? [])[0]?.installPath).filter(Boolean);
    plugins = Object.values(on).filter(Boolean).length;
    skills = skillsIn([...dirs(path.join(home, 'skills')), ...dirs(path.join(project, '.claude/skills')), ...roots.flatMap(r => dirs(path.join(r, 'skills')))]);
    const main = [path.join(home, '.claude.json'), `${home}.json`].map(json).find(j => Object.keys(j).length) ?? {};
    const names = o => Object.keys(o ?? {}).length;
    servers = names(main.mcpServers) + names(main.projects?.[path.resolve(project)]?.mcpServers) + names(json(path.join(project, '.mcp.json')).mcpServers) + roots.reduce((n, r) => n + names(json(path.join(r, '.mcp.json')).mcpServers ?? {}), 0);
  } else {
    add('your own AGENTS.md', (size(path.join(home, 'AGENTS.override.md')) || size(path.join(home, 'AGENTS.md')) || '').length);
    add('project AGENTS.md files', parents(project).reduce((n, d) => n + (size(path.join(d, 'AGENTS.md'))?.length ?? 0), 0));
    skills = skillsIn([...dirs(path.join(home, 'skills')), ...dirs(path.join(os.homedir(), '.agents/skills')), ...dirs(path.join(project, '.agents/skills'))]);
    servers = new Set([...(size(path.join(home, 'config.toml')) ?? '').matchAll(/^\[mcp_servers\.("[^"]+"|[^\].]+)/gm)].map(m => m[1])).size;
  }
  return { files, skills: skills.count, skillTokens: tok(skills.chars), servers, plugins };
}

// ---------- the report ----------

const n = x => Math.round(x).toLocaleString('en-US');
const k = x => x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1000 ? `${Math.round(x / 1000)}k` : String(Math.round(x));
const s = (c, one, more = `${one}s`) => `${n(c)} ${c === 1 ? one : more}`;
const middle = a => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0;

export function causes(t, set, names) {
  const list = [], share = x => t.total ? x / t.total : 0;
  const add = (id, title, cost, facts, fix) => { if (share(cost) >= 0.01) list.push({ id, title, share: share(cost), facts, fix }); };
  add('long', 'Long sessions', t.long, `${s(t.longRequests, 'request')} carried more than ${k(LONG)} tokens of history. The largest carried ${k(t.biggest)}.`,
    `Start a new session when the task changes, and use /compact at a natural break in a long one.`);
  const biggestFile = [...set.files].sort((a, b) => b.tokens - a.tokens)[0];
  add('startup', 'What loads before you type', t.startup, `In half of your sessions every request carried at least ${k(middle(t.floors))} tokens: built-in instructions, tools, your setup and the first message. In this project your setup includes ${[...set.files.map(f => `${f.label} (${k(f.tokens)})`), `${s(set.skills, 'skill')} (${k(set.skillTokens)})`, s(set.servers, 'MCP server')].join(', ')}.`,
    biggestFile?.tokens > 2000 ? `Shorten ${biggestFile.label}. Move steps that only some tasks need into a skill.` : 'Turn off plugins, skills and MCP servers you do not use.');
  const why = [[t.missWhy.break, 'after a break'], [t.missWhy.model, 'after a model change'], [t.missWhy.other, 'for another reason']].filter(x => x[0]).map(x => `${x[0]} ${x[1]}`).join(', ');
  add('misses', 'Cache misses', t.miss, `${s(t.missCount, 'time')} the whole history was processed again at full price: ${why}. That was ${k(t.missTokens)} tokens.`,
    t.missWhy.model > t.missWhy.break ? 'Choose the model at the start of a session and keep it.' : t.missWhy.break ? 'Before a long break, finish the task or write a handover. Come back to a new session.' : 'Avoid changing tools, plugins or models in the middle of a task.');
  const top = Object.entries(t.programs).sort((a, b) => b[1] - a[1]).filter(([p]) => p !== 'other').slice(0, 3).map(([p, x]) => `${p} ${k(x)}`).join(', ');
  add('commands', 'Large command output', t.commands, `${s(t.commandCount, 'output')} above ${k(BIG)} characters, about ${k(t.commandTokens)} tokens. ${top ? `Largest sources: ${top}.` : ''}`,
    'Ask for narrower commands: one test file, a line range, or a count first.');
  const files = Object.entries(t.repeatFiles).sort((a, b) => b[1] - a[1]);
  add('repeats', 'Reading the same file again', t.repeats, `${s(t.repeatCount, 'repeat read')} of ${s(files.length, 'unchanged file')}, about ${k(t.repeatTokens)} tokens.${names && files.length ? ` Most often: ${files.slice(0, 3).map(([f, c]) => `${path.basename(f)} (${c})`).join(', ')}.` : ''}`,
    'Ask the agent to use what it already read, or to read only the lines it needs.');
  add('other', 'Large results from other tools', t.other, `File reads excluded. About ${k(t.otherTokens)} tokens from web pages, MCP tools and similar.`, 'Ask for a summary or the one section you need. Send wide searches to a subagent.');
  return list.sort((a, b) => b.share - a.share);
}

const pc = x => x >= 0.1 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`;
const wrap = (text, pad) => text.split(' ').reduce((a, w) => { if ((a.at(-1) + w).length > 88) a.push(''); a[a.length - 1] += `${w} `; return a; }, ['']).map(l => pad + l.trimEnd()).join('\n');
const trimLine = t => `Already shortened: ${s(t.alreadyTrimmed, 'output')}. It could also have shortened ${n(t.couldTrimCount)} of ${s(t.bash, 'command output')}, about ${k(t.couldTrimTokens)} tokens.`;
const SMALL = 'Shares are of your weighted usage: tokens multiplied by list price for their type, because plans do not publish an exact formula. Causes overlap, so they do not add up to 100%. Tool output sizes assume 4 characters per token.';

function split(t) {
  return [['Re-reading history from cache', t.read], ['Writing new history to cache', t.write], ['Output, including thinking', t.output], ['Input not cached', t.input]].map(([a, b]) => [a, t.total ? b / t.total : 0]);
}
export function asText(d) {
  const out = [`${d.title}, last ${s(d.days, 'day')}`, `${s(d.t.sessions, 'session')}, ${s(d.t.requests, 'request')}${d.t.sub ? `, ${pc(d.t.sub / d.t.total)} of usage by subagents` : ''}`, ''];
  if (!d.t.requests) return [...out, 'No usage found in this period.'].join('\n');
  out.push('BIGGEST CAUSES', '');
  d.causes.forEach((c, i) => out.push(`${i + 1}. ${c.title}: ${pc(c.share)}`, wrap(c.facts, '   '), wrap(`Fix: ${c.fix}`, '   '), ''));
  if (!d.causes.length) out.push('Nothing stands out.', '');
  out.push('WHERE THE USAGE WENT', '', ...split(d.t).map(([a, b]) => `   ${a.padEnd(32)}${pc(b).padStart(6)}`), '');
  if (d.agent === 'claude') out.push('AUTOMATIC TRIMMING', '', wrap(trimLine(d.t), '   '), '');
  if (d.causes.length) out.push(`START HERE: ${d.causes[0].title}. Fix one cause, then run this again after a few days.`, '');
  if (d.agent === 'claude') out.push('Claude Code\'s own /usage shows your plan limits and which skills, plugins and MCP servers used them.', '');
  out.push(wrap(SMALL + (d.t.unknownModels ? ' Some models are not in the price table, so a middle price was used for them.' : ''), ''));
  return out.join('\n');
}
const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function asHtml(d) {
  const max = Math.max(...d.causes.map(c => c.share), 0.01);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(d.title)}</title><style>
:root{color-scheme:light dark;--bg:#fff;--ink:#1c1f23;--soft:#5c6470;--line:#dfe3e8;--bar:#0b6e4f}@media(prefers-color-scheme:dark){:root{--bg:#15181b;--ink:#e8eaed;--soft:#a3abb5;--line:#30363d;--bar:#4cc295}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem}h1{font-size:1.5rem;margin:0}h2{font-size:1.1rem;margin:2rem 0 .5rem}p{margin:.25rem 0}.soft{color:var(--soft)}
ol{list-style:none;margin:0;padding:0}li{border-top:1px solid var(--line);padding:1rem 0}.top{display:flex;justify-content:space-between;font-weight:600}.bar{height:8px;border-radius:4px;background:var(--bar);margin:.4rem 0 .6rem}table{border-collapse:collapse;width:100%}td{border-top:1px solid var(--line);padding:.4rem 0}td:last-child{text-align:right;font-variant-numeric:tabular-nums}.small{font-size:.85rem}</style>
<main><h1>${esc(d.title)}, last ${s(d.days, 'day')}</h1><p class="soft">${s(d.t.sessions, 'session')}, ${s(d.t.requests, 'request')}</p><h2>Biggest causes</h2><ol>
${d.causes.map(c => `<li><div class="top"><span>${esc(c.title)}</span><span>${pc(c.share)}</span></div><div class="bar" style="width:${(c.share / max * 100).toFixed(1)}%"></div><p>${esc(c.facts)}</p><p><b>Fix:</b> ${esc(c.fix)}</p></li>`).join('\n') || '<li>Nothing stands out.</li>'}</ol>
<h2>Where the usage went</h2><table>${split(d.t).map(([a, b]) => `<tr><td>${a}</td><td>${pc(b)}</td></tr>`).join('')}</table>${d.agent === 'claude' ? `<h2>Automatic trimming</h2><p>${esc(trimLine(d.t))}</p>` : ''}<p class="soft small" style="margin-top:1.5rem">${esc(SMALL)}</p></main></html>\n`;
}

async function main(argv) {
  const opt = { days: 7, project: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--names' || a === '--json') opt[a.slice(2)] = true;
    else if (['--days', '--agent', '--project', '--html'].includes(a) && argv[i + 1]) opt[a.slice(2)] = argv[++i];
    else { console.error('Usage: waste-report.mjs [--days 7] [--agent claude|codex] [--project <folder>] [--names] [--json] [--html <file>]'); process.exit(2); }
  }
  opt.days = Number(opt.days);
  if (!(opt.days > 0) || (opt.agent && !/^(claude|codex)$/.test(opt.agent))) { console.error('--days needs a number above 0, and --agent needs claude or codex.'); process.exit(2); }
  const homes = { claude: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), codex: process.env.CODEX_HOME || path.join(os.homedir(), '.codex') };
  const since = Date.now() - opt.days * 864e5, all = [];
  for (const agent of opt.agent ? [opt.agent] : ['claude', 'codex']) {
    const logs = path.join(homes[agent], agent === 'claude' ? 'projects' : 'sessions');
    if (!fs.existsSync(logs)) { if (opt.agent) console.error(`No ${agent} logs found on this computer.`); continue; }
    const t = analyse(await (agent === 'claude' ? readClaude(homes.claude, since, new Set()) : readCodex(homes.codex, since)), since);
    const set = setup(agent, homes[agent], opt.project);
    if (!t.requests && !opt.agent) continue;
    if (!opt.names) t.repeatFiles = Object.fromEntries(Object.values(t.repeatFiles).map((c, i) => [`file ${i + 1}`, c]));
    all.push({ agent, title: agent === 'claude' ? 'Claude Code token report' : 'Codex token report', days: opt.days, t, setup: set, causes: causes(t, set, opt.names) });
  }
  if (!all.length) { console.log('No usage found on this computer in this period.'); return; }
  if (opt.html) { fs.writeFileSync(opt.html, all.map(asHtml).join('\n')); console.log(`Saved ${opt.html}`); }
  else if (opt.json) console.log(JSON.stringify(all.map(({ t, ...d }) => ({ ...d, totals: t })), null, 2));
  else console.log(all.map(asText).join('\n\n'));
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
