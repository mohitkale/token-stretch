---
name: work-within-usage-limits
description: Make a small AI plan last longer without cutting quality. Use when deciding whether to start fresh, compact, change model or effort, hand over to a new session, or run a long test or build.
license: MIT
compatibility: The output script needs Node.js 20 or later.
---

# Work within usage limits

Quality comes first. A wrong answer that has to be redone costs more than any saving here.

**Start fresh, or stay?**
- The next task is different: write a handover if anything must be remembered, then start a new session.
- Same task, natural break, long history: compact, and say what to keep.
- In the middle of a hard problem: stay. Losing details now costs more later.
- Going away for longer than the cache lasts (often an hour or less): hand over or compact before the break, not after.

**Which model and effort?**
- Hard to check, risky or unclear work: the strongest model.
- Small, clear work that a test can check, such as renames, formatting or simple edits: a smaller model or lower effort.
- Choose at the start of a session. Changing the model later makes it process the whole history again.
- If the smaller model fails twice, go back to the stronger one.

**While working**
- Search first, then read only the lines needed. Do not read an unchanged file twice.
- Run the one test that matters while editing, and all tests at the end.
- Never skip tests, checks or needed reading to save tokens.

**Long test, build and install output**
Run the command through the script in this skill's folder:

```
node scripts/trim-output.mjs -- npm test
node scripts/trim-output.mjs -c "npm run build && npm test"
```

It hides only lines it knows are routine, such as passed tests and downloads, and folds repeated lines. Everything else stays, the exit code is the same, and the last line names a file with the full output. Read that file if anything is unclear. Output it does not recognise is not touched. Do not use it for commands that ask questions or never finish. If the output already ends with a `[token-stretch: ...]` line, a hook did this for you.

Do not pipe test output to `tail` or `head` alone: failures can be cut off and the exit code is lost.

**Handing over**
Use [references/handover.md](references/handover.md). Show it to the user before the old session ends.
