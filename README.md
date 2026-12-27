# token-stretch

Make a small AI coding plan last longer, without hiding anything that matters.

Free and $20 plans run out fast. token-stretch reads the logs already on your computer, shows what is using up your limit, and helps you fix the biggest cause first. It also shortens long test and build output.

![Token report made from synthetic demo logs](docs/images/waste-report.png)

*Real output from made-up demo logs.*

## What you get

| Part | What it does | Works in |
| :- | :- | :- |
| `find-token-waste` skill | Shows the biggest causes with numbers, then proposes one fix at a time | Claude Code and Codex logs |
| `work-within-usage-limits` skill | When to start fresh, compact, or use a smaller model, and how to hand over without losing decisions | Any agent that reads skills |
| Output script | Runs a command, hides routine lines, keeps the exit code, saves the full output | Any agent that can run Node.js |
| Automatic trimming | Does the same for recognised commands, with no action from you | Claude Code only |
| Long session message | Tells you on screen when a session passes 100k tokens, and again at each further 100k | Claude Code only |

Claude Code's own `/usage` already shows your plan limits and gives suggestions. Use it too. This report adds repeat file reads, large command output, the reasons for cache misses, and Codex.

## Install

You need Node.js 20 or later.

**Claude Code**

```
/plugin marketplace add mohitkale/token-stretch
/plugin install token-stretch@token-stretch
```

**Other agents**

```
npx skills add mohitkale/token-stretch
```

This copies the two skills. It does not add the automatic parts.

**Codex as a plugin:** the repository has the portable `plugin.json` that OpenAI describes. It has not been tested in Codex.

Then ask: "What is using up my tokens?"

## What is automatic, and where

| Protection or feature | Claude Code | Codex, Cursor and others |
| :- | :- | :- |
| Shorter output | Automatic, for successful commands | The skill asks the agent to use the script |
| Unrecognised lines are kept | Yes | Yes, in the script |
| Long session message | Automatic | No. The skill explains when to start fresh |
| Asking before any change to your setup | Instruction in the skill | Instruction in the skill |

Codex hooks can replace a tool result only by reporting it as blocked, or change a command only by approving it for you. Neither is safe here, so there is no Codex hook.

## How trimming stays safe

- It hides a line only if the line matches a known routine pattern, such as a passed test, a download or a compile step. Everything else stays, unchanged.
- One exception: if the same line comes more than 4 times in a row, it is shown once with a count. Lines that suggest trouble are never folded.
- A line with any word that suggests trouble stays, even in a passed test's name. So do the lines around a problem, the first 3 lines and the last 10.
- It acts only on commands it knows. Pipes, redirects and unknown commands are left alone. So is output under 4,000 characters.
- The full output is saved first, readable only by you, and removed after 7 days the next time something is saved. If it cannot be saved, nothing is trimmed.
- The last line says how many lines were hidden and where the full output is.
- To turn off both automatic parts, set the environment variable `TOKEN_STRETCH=off`.

![The same test run before and after, with the failure kept](docs/images/trimmed-output.png)

*A real test run on a made-up project, through the output script.*

## What was measured

**Do failures survive?** 292 failure cases were planted at 6 places in 12 made-up outputs: 1,752 checks. All 1,752 survived. The first version lost 4 of them: a 404 during `npm ci`. That is fixed and has a test. For comparison, keeping only the last 100 lines kept 753.

Real runs of Node's test runner, Python's `unittest` and `swift test`, with a failing test at the start, middle or end, kept every failure line and the same exit code.

**How much is hidden?** Between 38% and 95% of the characters in the made-up outputs, and 44% to 92% in the real runs. These are long outputs chosen to test trimming. **This is not how much longer your plan will last.**

**Will it help you?** Maybe not much. Newer models often shorten output themselves with `tail` or `grep`, and then the trimmer has nothing to do. The report shows how many of your own commands it could have shortened. For many people, long sessions and cache misses will matter more.

**What does the plugin cost?** Its two skill descriptions add 424 characters to each session. Claude Code 2.1.358 estimates 104 tokens. Using a skill adds about 360 or 500 tokens more. The hooks add no tokens, but each command and each reply waits for Node.js to start: about 0.2 seconds on a busy laptop.

**Does it break prompt caching?** No. In captured requests from Claude Code 2.1.358, output was shortened before it was first sent, and all earlier messages stayed the same.

**Is the work as good with the plugin as without?** In a small test, yes, but the test says little about the trimmer. Claude Code with Sonnet 5.6 did 4 small tasks, 3 times each way. All 12 runs were correct with the plugin, and all 12 without it. The total list price was $0.70 with and $0.74 without. That gap is within normal variation, so it is not a saving. The trimmer never acted in the 12 runs with the plugin: the agent piped its output or joined commands together, and those are left alone.

Method, full tables and how to repeat them: [bench/README.md](bench/README.md).

## Limits

- **Failed commands are not shortened automatically.** Claude Code does not let a hook change them. It cuts very long failures itself, in the middle. The output script handles both.
- Automatic trimming works in Claude Code 2.1.358. Version 2.1.114 ignores it and shows the full output. Versions between were not tested.
- Bad news written exactly like a pass can be hidden, for example `✓ uploaded 0 files`. It is still in the full copy.
- The report's percentages are estimates based on list prices, because plans do not publish an exact formula.
- The automated tests pass on macOS, Linux and Windows. In a live session it was tried only in Claude Code on macOS, not in Codex or Cursor. The report was tested on Codex logs.

## Privacy

Everything stays on your computer. Nothing is sent anywhere. The report prints sizes and counts, never prompts, code or commands. File names appear only if you ask with `--names`. Saved full outputs can hold whatever the command printed.

## Development

```
npm test
npm run bench
```

After changing `trim-core.mjs`, run `node tools/sync-shared.mjs`. MIT licence.
