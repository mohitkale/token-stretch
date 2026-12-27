# Fixes, by cause

Read only the part you need. Show every change before you make it.

## Long sessions
Each step sends the whole conversation again. Cached history is cheap per token, but a long session has many tokens and many steps.
- New task: start a new session. This costs nothing.
- Same task at a natural break: compact, and say what to keep, for example `/compact keep the failing test names and the decisions`.
- Wrong turn: go back to an earlier point (`/rewind` in Claude Code) instead of arguing. The earlier history is still cached.
- Risk: a new session forgets. Write a handover first if decisions matter.

## What loads before you type
Large instruction files, skill descriptions and tools are in every request.
- Instruction files (`CLAUDE.md`, `AGENTS.md`): suggest cuts line by line. Good candidates: text the agent can see in the code, old notes, steps for one kind of task. Move those steps to a skill, which loads only when needed. Claude Code's docs suggest staying under 200 lines.
- Keep rules about safety, style and commands. If unsure, keep the line.
- Skills, plugins and MCP servers: list them and ask which ones the user has used this month. Turn off, do not delete.
- Make these changes between tasks, not during one.
- Risk: the agent stops following a rule you removed. Keep a copy of the old file.

## Cache misses
The provider keeps recent history ready for a limited time. After that, or after some changes, all of it is processed again at full price.
- After a break: finish or hand over before a long pause. On a Claude subscription the main conversation is normally kept for one hour; on usage credits or an API key, five minutes.
- After a model change: choose the model at the start. The same goes for fast mode and, on older models, the effort level.
- Compacting after the cache has gone is the expensive moment. Compact before the break.

## Large command output
- Ask for less at the source: one test file, a quiet flag, a line range, a count before a list.
- Long test or build runs: this project's `work-within-usage-limits` skill has a script that hides routine lines, keeps the rest and saves a full copy.
- Do not cut test output with `tail` alone. It can drop the first failure, and in most shells the exit code becomes the one from `tail`.

## Reading the same file again
- Ask the agent to use what it already read, unless the file changed.
- For large files, search first and read only the lines needed.
- Risk: old content. If the file may have changed, read it again.

## Large results from other tools
- Ask for one section or a summary, not a whole page.
- Send wide searches to a subagent, so only its answer comes back. The subagent uses the plan too, so do this only for noisy work.
