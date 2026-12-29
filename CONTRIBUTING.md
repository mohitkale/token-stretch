# Contributing to token-stretch

Thank you for helping. Bug reports, small fixes and clearer texts are all welcome.

- **Found a problem?** Open an [issue](https://github.com/mohitkale/token-stretch/issues) with what you did, what you expected and what happened.
- **A larger change?** Open an issue first, so that nobody does work that does not fit.
- **A security problem?** Read [SECURITY.md](SECURITY.md) first.

## Run the tests

You need Node.js 22 or later.

```bash
npm test       # all tests
npm run bench  # the measurements in the README
```

There is nothing to install.

GitHub runs the checks again on every pull request.

## Rules

- Never post your own logs. Make a small made-up log that shows the problem.
- Nothing that may be an error can be left out of a shortened output. Add a test for each new rule.
- After a change in `trim-core.mjs`, run `node tools/sync-shared.mjs`.
- Update a number in the README only from a real run.
- Say in the pull request what you tested, and what you did not test.

By contributing, you agree that your work is published under the [MIT license](LICENSE).
