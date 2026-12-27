---
name: find-token-waste
description: Find what is using up a Claude Code or Codex plan and fix the biggest cause first. Use when limits run out too fast or the user asks where their tokens went.
license: MIT
compatibility: Needs Node.js 20 or later. Reads local Claude Code or Codex logs.
---

# Find token waste

Show the user what is using up their plan, in plain words with numbers. Then fix one cause at a time. Change nothing without a yes.

1. **Run the report** from this skill's folder. It is read-only and prints sizes and counts, never prompts, code or commands.

   ```
   node scripts/waste-report.mjs --project <the user's project folder>
   ```

   It covers 7 days. Options: `--days 30`, `--agent claude` or `--agent codex`, `--names` (shows file names; ask first), `--html <file>`.

2. **Explain the top three causes** in one or two short sentences each. Say that shares are estimates and overlap. In Claude Code, also suggest `/usage`: it shows the real plan limits and has its own suggestions. Do not repeat what the user already saw there.

3. **Propose one fix**, for the biggest cause the user can change. Read [references/fixes.md](references/fixes.md) for that cause only. Show the exact change and what could get worse. Wait for a yes.

4. **Make that one change**, and say how to undo it. Stop there. Suggest running the report again after a few days of normal work.

Rules:
- Never open the log files yourself. They hold private text and are very large.
- Never promise a saving. Give the measured number and say what it measures.
- Never remove an instruction, skill, plugin or server because it is large. Ask whether it is used.
- If the report finds nothing above 5%, say the setup is fine.
