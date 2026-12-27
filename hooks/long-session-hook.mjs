// Claude Code Stop hook. When a session gets long it tells the user once, on
// screen. The message is not added to Claude's context, so it costs no tokens.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STEP = 100_000; // tell the user at 100k tokens, then at each further 100k

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (input.hook_event_name === 'Stop' && !('turn_id' in input) && process.env.TOKEN_STRETCH !== 'off') {
    const size = fs.statSync(input.transcript_path).size, want = Math.min(size, 1_000_000), buf = Buffer.alloc(want);
    const fd = fs.openSync(input.transcript_path, 'r'); fs.readSync(fd, buf, 0, want, size - want); fs.closeSync(fd);
    let context = 0;
    for (const line of buf.toString('utf8').split('\n').reverse()) {
      if (!line.includes('"type":"assistant"')) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      const u = o.message?.usage; if (o.isSidechain || !u || o.message.model === '<synthetic>') continue;
      context = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0); break;
    }
    const dir = path.join(process.env.CLAUDE_PLUGIN_DATA || path.join(os.tmpdir(), `token-stretch-${process.getuid?.() ?? 'user'}`), 'long-session');
    const file = path.join(dir, String(input.session_id).replace(/[^\w-]/g, '')), level = Math.floor(context / STEP);
    let before = 0; try { before = Number(fs.readFileSync(file, 'utf8')) || 0; } catch { /* first time */ }
    if (level !== before) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const f of fs.readdirSync(dir)) if (Date.now() - fs.statSync(path.join(dir, f)).mtimeMs > 7 * 864e5) fs.unlinkSync(path.join(dir, f));
      fs.writeFileSync(file, String(level), { mode: 0o600 });
    }
    if (level > before) process.stdout.write(JSON.stringify({ systemMessage: `token-stretch: this session now carries about ${Math.round(context / 1000)}k tokens, and every step reads them again. New task next? Use /clear, after asking for a handover if you need one. Same task? Carry on, or use /compact at a natural break.` }));
  }
} catch { /* never get in the way */ }
