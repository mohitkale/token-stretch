# How it was measured

Nothing here uses an AI plan. Measured on macOS with Node.js 24.

## 1. Planted failures: `node bench/survival.mjs`

`formats.mjs` holds made-up outputs in the layout of 12 tools. Into each one we plant, one at a time, failures typical of that tool, plus 21 that could appear anywhere. Many of these have no word such as "error": `1 != 2`, `Killed`, a message in French or Japanese. Each is planted at six places from start to end. A failure survives only if all its lines are still there, unchanged and together.

The last column shows the same check for keeping only the last 100 lines, as in the example hook in Claude Code's docs.

Results: [results-survival.md](results-survival.md). The outputs are made up, so real tools may print lines we did not think of. Those lines are kept, because only known routine lines are hidden.

**Failures found while testing**
- `npm http fetch GET 404` was treated as a normal download. Lost 4 of 1,752. Fixed: only 200 and 304 count as normal.
- The check for "3 of 5 passed" also matched version numbers in web addresses, so too little was hidden. Fixed.
- One run of the real-tool test reported a lost line. The trimmer was right: the test searched for `7777`, which also appeared in the time of a passed test. The test now uses a longer number.

**Known loss:** a line that looks exactly like a pass but means something bad, such as `✓ uploaded 0 files`. A test records this.

To check the tests themselves, we broke the trimmer in five ways. The tests failed each time.

## 2. Real tools: `node bench/real.mjs --swift --write`

Makes throwaway projects with 150 tests, with one failing test at the start, middle or end, and runs them through the output script. Compares the shortened output with the saved full copy of the same run, and the exit code with a plain run. Results: [results-real.md](results-real.md).

Jest, Vitest, pytest, Cargo, Go, Maven, Gradle, npm, CMake and Docker were tested only with made-up output.

## 3. Inside Claude Code

We ran Claude Code 2.1.358 and 2.1.114 with an empty settings folder against a small fake API on the same computer, and saved every request. This shows exactly what the model would receive.

| Check | 2.1.358 | 2.1.114 |
| :- | :- | :- |
| Passed run of 150 tests, characters sent | 10,419 without, 3,605 with | Not shortened |
| Failing run hidden by `\|\| true` | 10,992 without, 4,943 with, failure kept | Not shortened |
| Failed command | Unchanged | Unchanged |
| Earlier messages the same in every later request | Yes | Yes |
| Characters added by the plugin at the start | 424 | 424 |
| Long session message | Shown once, not sent to the model | Not seen in non-interactive mode |

The fake API is not part of this repository.

## Not measured

Whether real tasks turn out equally well with and without the plugin, and how much longer a plan lasts.

`node bench/tasks.mjs --run` is ready to compare four small tasks with and without the plugin. It uses your plan, so it has not been run yet. `node bench/tasks.mjs --check` tests its graders and uses nothing.
