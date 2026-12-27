# Changelog

## 0.1.1 - 2026-12-28

- Fixed: on Windows, the output script could not start `npm`, `npx` and similar commands.
- The tests now run on Windows, Linux and macOS.
- Added a small comparison of real tasks with and without the plugin. See `bench/README.md`.

## 0.1.0 - 2026-12-28

- `find-token-waste`: a private report on what uses up a Claude Code or Codex plan, and one fix at a time.
- `work-within-usage-limits`: when to start fresh, compact, change model or hand over, and a script that shortens long output and keeps the exit code.
- Claude Code only: automatic trimming of recognised test, build and log output, and a message when a session gets long.
