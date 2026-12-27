// Writes made-up Claude Code and Codex logs, for tests and screenshots.
//   node tools/demo-logs.mjs <empty folder>
import fs from 'node:fs';
import path from 'node:path';

export const SECRET = 'SECRET-do-not-print';
export function makeDemo(root) {
  const claude = path.join(root, 'claude'), codex = path.join(root, 'codex'), project = path.join(root, 'project');
  const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  const passing = Array.from({ length: 240 }, (_, i) => `tests/test_cart.py::test_total_${i} PASSED [ ${String(Math.floor(i / 2.4)).padStart(2)}%]`).join('\n');
  put(path.join(claude, 'CLAUDE.md'), `${SECRET}\n${'Use short names. '.repeat(400)}`);
  put(path.join(project, 'CLAUDE.md'), 'Run the tests before you finish. '.repeat(900));
  put(path.join(project, 'AGENTS.md'), 'Run the tests before you finish. '.repeat(300));
  for (let i = 0; i < 24; i++) put(path.join(claude, 'skills', `demo-${i}`, 'SKILL.md'), `---\nname: demo-${i}\ndescription: ${'A made-up skill used for the demo. '.repeat(8)}\n---\n${SECRET}\n`);
  put(path.join(claude, '.claude.json'), JSON.stringify({ mcpServers: { a: {}, b: {}, c: {} } }));

  let id = 0;
  // plan: list of [minutes since last step, tool, input, result, extra fields]
  const session = (name, daysAgo, base, plan, model = 'claude-sonnet-5-6') => {
    let time = Date.now() - daysAgo * 864e5, context = base, cached = 0, lines = [];
    const say = o => lines.push(JSON.stringify({ sessionId: name, isSidechain: false, timestamp: new Date(time).toISOString(), ...o }));
    say({ type: 'user', message: { role: 'user', content: `${SECRET} please fix the cart` } });
    let m = model;
    for (const [wait, tool, input, result, extra = {}] of plan) {
      time += wait * 60e3; if (extra.model) m = extra.model;
      const cold = wait > 60 || extra.model, call = `toolu_${++id}`, read = cold ? 0 : cached;
      say({ type: 'assistant', message: { id: `msg_${id}`, model: m, role: 'assistant', content: [{ type: 'tool_use', id: call, name: tool, input }],
        usage: { input_tokens: 4, cache_read_input_tokens: read, cache_creation_input_tokens: context - read, cache_creation: { ephemeral_1h_input_tokens: context - read, ephemeral_5m_input_tokens: 0 }, output_tokens: 350 } } });
      say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: result, is_error: !!extra.error }] } });
      cached = context; context += Math.round(result.length / 4) + 500;
    }
    put(path.join(claude, 'projects/-demo', `${name}.jsonl`), `${lines.join('\n')}\n`);
  };
  const code = `${SECRET}\n${'const total = items.reduce(add, 0);\n'.repeat(500)}`;
  const read = f => ['Read', { file_path: `/demo/src/${f}` }, code], test = ['Bash', { command: 'python -m pytest -v' }, passing];
  const log = ['Bash', { command: 'cat server.log' }, `${SECRET}\n${'10:00:00 request handled in 12 ms\n'.repeat(700)}`];
  const mixed = Array.from({ length: 90 }, (_, i) => [i === 40 ? 95 : 2, ...(i % 9 === 0 ? test : i % 5 === 0 ? log : i % 4 === 0 ? read('cart.js') : ['Bash', { command: `git diff ${SECRET}` }, 'one line'])]);
  session('demo-long', 3, 34_000, mixed);
  session('demo-day', 2, 34_000, mixed.slice(0, 45));
  session('demo-switch', 1, 34_000, Array.from({ length: 24 }, (_, i) => [3, ...(i % 6 === 0 ? test : read(i % 2 ? 'cart.js' : 'tax.js')), i === 15 ? { model: 'claude-opus-5-6' } : {}]));
  session('demo-short', 1, 34_000, mixed.slice(0, 8));

  let total = 0; const out = [], t0 = Date.now() - 864e5, w = (type, payload, i) => out.push(JSON.stringify({ timestamp: new Date(t0 + i * 6e4).toISOString(), ordinal: out.length, type, payload }));
  w('session_meta', { id: 'demo', source: 'cli' }, 0); w('turn_context', { model: 'gpt-6.2-sol' }, 0);
  for (let i = 0; i < 60; i++) {
    w('response_item', { type: 'function_call', call_id: `c${i}`, name: 'exec_command', arguments: JSON.stringify({ cmd: `rg ${SECRET}` }) }, i);
    w('response_item', { type: 'function_call_output', call_id: `c${i}`, output: SECRET + 'x'.repeat(i % 3 ? 200 : 9000) }, i);
    const input = 18_000 + i * 2500; total += input;
    w('event_msg', { type: 'token_count', info: { total_token_usage: { total_tokens: total }, last_token_usage: { input_tokens: input, cached_input_tokens: i ? input - 2500 : 0, output_tokens: 300 } } }, i);
  }
  put(path.join(codex, 'sessions/2026/01/01/rollout-demo.jsonl'), `${out.join('\n')}\n`);
  return { claude, codex, project };
}
if (process.argv[1]?.endsWith('demo-logs.mjs')) {
  const root = process.argv[2];
  if (!root || (fs.existsSync(root) && fs.readdirSync(root).length)) { console.error('Give an empty folder.'); process.exit(2); }
  console.log(JSON.stringify(makeDemo(path.resolve(root))));
}
