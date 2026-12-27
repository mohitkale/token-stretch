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

## 4. Real tasks: `node bench/tasks.mjs --run` (uses your plan)

Claude Code 2.1.358 with Sonnet 5.6 on a Pro plan did four small tasks in throwaway projects: fix a bug, add a function, name the slowest test, and act on a quiet note in a long build. Each ran three times with the plugin and three times without, with personal settings left out of both. Checks the agent never saw graded the work. `--check` tests those checks and uses nothing.

Results: [results-tasks.md](results-tasks.md), one line per run in [results-tasks.jsonl](results-tasks.jsonl).

| | Correct | Total list price | Runs with trimming |
| :- | -: | -: | -: |
| Without the plugin | 12 of 12 | $0.74 | 0 of 12 |
| With the plugin | 12 of 12 | $0.70 | 0 of 12 |

What this shows: having the plugin installed did no harm in these tasks. What it does not show: a saving, or whether trimmed output leads to worse work, because no output was trimmed. The slowest-test task was made to be hard for the trimmer, but it was not put to the test.

Why nothing was trimmed: in two extra runs that recorded the commands, the agent ran `npm test 2>&1 | tail -n 150`, and joined the build with `cat` and `ls`. The trimmer leaves such commands alone.

**Mistakes in our own setup.** Five earlier trial runs are not counted. In the first four the bug-fix task had no failing test, because of our mistake, and the first two each had one blocked action, probably from a temporary folder path problem that we then fixed. In the fifth, a repeat of the same broken task, the agent said that nothing failed and changed nothing. `--check` now confirms that each task has its problem. One more pair, after the fix, was correct both ways and is not counted either. In one of the early runs the trimmer did act.

## Not measured

How much longer a plan lasts, larger tasks, other models, and work that depends on trimmed output.
