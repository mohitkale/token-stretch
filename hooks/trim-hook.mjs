// Claude Code PostToolUse hook. It can only shorten what Claude reads after a
// command has finished. If anything at all is unclear it prints nothing, and
// Claude Code then uses the original output.
import fs from 'node:fs';
import { trim } from '../skills/work-within-usage-limits/scripts/trim-core.mjs';

try {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const r = input.tool_response;
  const ours = input.hook_event_name === 'PostToolUse' && input.tool_name === 'Bash'
    && !('turn_id' in input)                         // Codex: cannot replace output this way
    && r && typeof r === 'object' && typeof r.stdout === 'string'
    && !r.interrupted && !r.isImage && !r.backgroundTaskId && !r.persistedOutputPath;
  if (ours && process.env.TOKEN_STRETCH !== 'off') {
    const next = { ...r };
    for (const key of ['stdout', 'stderr']) {
      const t = trim(input.tool_input?.command, r[key]);
      if (t) next[key] = t.text;
    }
    if (next.stdout !== r.stdout || next.stderr !== r.stderr)
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: next } }));
  }
} catch { /* leave the output as it was */ }
