---
description: >-
  How Jest Runner assembles the VS Code debug configuration for each supported test framework.
---

# Debugging

Jest Runner assembles a **launch configuration** and hands it to `vscode.debug.startDebugging`; VS Code's JavaScript
debugger (or the Bun extension) does the rest. The code is `src/debug/DebugConfigurationProvider.ts`, called through
`TestRunnerConfig.getDebugConfiguration(file, testName)` by `TestRunner` and `DebugHandler`.

## The common base

```json
{
  "name": "Debug <Framework> Tests",
  "type": "node",                // "bun" for Bun
  "request": "launch",
  "console": "integratedTerminal",
  "internalConsoleOptions": "neverOpen",
  "cwd": "<getTestRunCwd(file)>"  // only with changeDirectoryToWorkspaceRoot
}
```

The `cwd` is that of a Test Explorer run, so Playwright and Deno find their config.

The user's `jestrunner.*DebugOptions` are laid over this base. The keys Jest Runner then sets for the framework
(below: `program`, `runtimeArgs`, ...) win; `args` from the options are appended to the generated ones.

## Per framework

| Framework | `program` / `runtimeExecutable` | `args` / `runtimeArgs` |
|---|---|---|
| Jest | `program`: the `jest.js` resolved from the working directory; else `runtimeExecutable: npx` with `--no-install jest` | `--runInBand` + the adapter's args (`<file regex> [-c] [-t] [runOptions]`), unquoted; no `--runInBand` with a custom command |
| Vitest | `program`: `vitest.mjs`; else npx | the adapter's args (`run <file> [--config] [-t]`) |
| Rstest | `program`: the `rstest` bin of `@rstest/core`; else npx | the adapter's args |
| Playwright | `program`: the `playwright` bin of `@playwright/test`; else npx | the adapter's args + `--workers=1` |
| Node.js | `program`: the test file, `runtimeExecutable` from `nodeTestCommand` when set | `runtimeArgs`: `--test [--test-name-pattern <name>] + nodeTestRunOptions` |
| Bun | `type: bun`, `program`: the test file | `runtimeArgs`: `test --inspect-wait [-t <name>] + bunRunOptions` |
| Deno | `runtimeExecutable: deno`, `port: 9229`, `attachSimplePort: 9229` | `runtimeArgs`: `test --inspect-brk --allow-all [--filter <name>] + denoRunOptions <file>` |

The test name is passed unquoted (placeholders replaced by `(.*?)`), since the debugger takes an array.

## Custom commands

A `jestrunner.*Command` for Jest, Vitest, Rstest or Playwright also shapes the session
(`getProgramCommandState` / `resolveCommandExecution`):

- `FOO=bar <cmd>`: the variables go into `env`.
- `node [--options] <script> [args]`: `<script>` is the `program`, the options are `runtimeArgs`, the args stay
  `args`; a `node` given with a path becomes `runtimeExecutable`. So
  `node --experimental-vm-modules ./node_modules/jest/bin/jest.js` is debuggable as written.
- Any other executable (`npx jest`, `yarn vitest`, `pnpm exec rstest`): `runtimeExecutable`, the rest and the
  generated test arguments as `runtimeArgs`.

In `nodeTestCommand` the executable becomes `runtimeExecutable` and its arguments `runtimeArgs`.

For Jest only, a `runtimeExecutable` in `jestrunner.debugOptions` takes over: `program` is dropped, your
`runtimeArgs` are kept and only the test's arguments are appended: file, `-c <config>`, name filter and
`jestrunner.runOptions` (the Create React App recipe relies on this).

## Environment

Later wins: the ESM env (Jest with `enableESM`: `NODE_OPTIONS` of the extension host plus
`--experimental-vm-modules`), the env of the command, the `env` of the `*DebugOptions`.

## What is *not* done

- No reporter and no test run: the Test Explorer records no result, the terminal shows the output.
- One file per Test Explorer request; **Debug Tests on Path** can debug a folder.
- No coverage.
