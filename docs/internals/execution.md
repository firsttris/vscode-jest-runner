---
description: >-
  How Jest Runner builds the command for each framework and runs it in the terminal or as a child process.
---

# Command Building & Execution

How a test file becomes a command line: the terminal path (one test or file) and the Test Explorer (many files,
batched). The debugger builds a launch configuration instead, see [Debugging](debugging.md).

## The pieces

```mermaid
flowchart LR
  subgraph Config["TestRunnerConfig (testRunnerConfig.ts)"]
    GC["getTestCommand(file)<br/>executable"]
    CWD["getTestRunCwd(file)<br/>working directory"]
    CFG["getJestConfigPath / getVitestConfigPath / getRstestConfigPath"]
    BTA["buildTestArgs(file, name, withQuotes, options)"]
  end
  FA["frameworkAdapters.ts<br/>buildJestArgs, buildVitestArgs, ..."]
  TAB["execution/TestArgumentBuilder.ts<br/>JestStrategy, VitestStrategy, ..."]
  TR["testRunner.ts<br/>TestRunner"]
  TM["TerminalManager.ts"]
  TRE["testController/TestRunExecutor.ts"]
  TPR["execution/TestProcessRunner.ts"]

  TR --> GC & CWD & BTA
  BTA --> FA
  TR --> TM
  TRE --> GC & CWD
  TRE --> TAB --> FA
  TAB --> CFG
  TRE --> TPR
```

### `TestRunnerConfig`: the facade

It wraps `config/Settings.ts` and the detection modules. `extension.ts` and `TestController` each create one.

- **`getTestCommand(file)`**, the executable:
  - Jest, Vitest, Rstest: the `*Command` setting (`${workspaceFolder}` and friends resolved), else
    `node <path/to/jest.js>` found with `resolveBinaryPath` from the working directory, else the project's package
    manager (`pnpm exec`, `yarn` or `npx --no-install <name>`, by lockfile).
  - Playwright: the setting, else `npx playwright`. Node.js: the setting, else `node`. Bun and Deno: `bun`, `deno`.
- **`getCwd(file)` / `getTestRunCwd(file)`**: see [Test Detection](test-detection.md#config-path-resolution-for-a-run).
- **`get*ConfigPath(file)`**: the config to pass explicitly, usually empty.
- **`buildTestArgs(file, testName, withQuotes, options)`**: calls the framework's adapter with the config path and
  `*RunOptions`.
- **`getEnvironmentForRun(framework, file)`**: only for Jest with `jestrunner.enableESM`: the existing
  `NODE_OPTIONS` plus `--experimental-vm-modules`.

### `frameworks.ts`: one definition per framework

`getFramework(name)` returns command, config path, run and debug options, argument builder and the supported
`actions` (`watch`, `updateSnapshots`, `coverage`, `currentFileCoverage`) with the options that start them.

`translateActionOptions` turns the `--watch`, `-u` or `--coverage` of a command or profile into those options. For a
missing action it throws `UnsupportedActionError`: a warning in the terminal path, the failure message in the Test
Explorer. Run options from the settings are not translated.

### `frameworkAdapters.ts`: one file, one test

Pure functions `(file, testName, withQuotes, options, configPath, runOptions) → string[]`. The terminal path uses
them, and so do single-file Test Explorer runs and the debugger (Jest, Vitest, Rstest, Playwright).

| Framework | Arguments |
|---|---|
| jest | `<file as escaped regex> [-c <config>] [-t ^name$] options runOptions` |
| vitest | `[run] <file> [--config <config>] [-t ^name$] options runOptions`; `run` only without `--watch`; the name pattern allows ` > ` between levels (Vitest 5) |
| node-test | `--test [--test-reporter <node-reporter.mjs> --test-reporter-destination stdout] [--test-name-pattern ^name$] options [coverage reporters] <file>` |
| bun | `test [-t ^name$] [--coverage --coverage-reporter=lcov] options runOptions <file>` |
| deno | `test --allow-all [--filter ^name$] --junit-path=.deno-report.xml options runOptions [--coverage=coverage] <file> [-- <script args>]` |
| playwright | `test [-g name] options runOptions <file>`; the file goes first when `-u` would be last, as it would be read as its mode |
| rstest | `[--config <config>] <file> [-t ^name$] options runOptions` |

- `withQuotes` wraps path and name with `quote()` (single quotes on POSIX, doubled double quotes on Windows). The
  terminal path needs it; spawn and debug paths pass arrays and pass `false` or unquote again.
- `appendUniqueArgs` / `prependUniqueArgs` (`utils/ArgUtils.ts`) merge lists without repeating a flag, keeping a
  flag with its value (`-t x`, `--config y`, `--reporter z`).

## The terminal path

`TestRunner` (`testRunner.ts`) handles the commands registered in `extension.ts`:

1. Save the document.
2. Take the test name from the CodeLens argument, else the editor selection (unquoted), else the parsed tree at the
   cursor line (`findCurrentTestName`): ancestors joined with spaces, regex-escaped, a `describe` line extended with
   `(\s[\s\S]*)?`.
3. `buildCommand` joins `getTestCommand(file)` and `buildTestArgs(file, name, true, options)`, re-quoted for
   `vscode.env.shell` (see [Windows](#windows)).
4. `TerminalManager.runCommand(command, { framework, cwd, env, preserveEditorFocus })` sends the text.

`TerminalManager`:

- keeps one terminal per name (`jest`, `vitest`, ...), `cwd` and `env`, which cannot change after creation;
- above five, disposes the least recently used one;
- neither reuses nor disposes a terminal with a watch until the shell integration reports its end or the terminal is
  closed. With shell integration, running the same watch command again only shows that terminal.

`runPreviousTest` repeats the last command (or debug configuration) with the same cwd and env.

The `current-test-coverage` glob (`getCoverageTarget`): `foo.test.ts` → `**/foo.ts` if that file is next to the
test, else `**/<test dir name>/**`.

## The Test Explorer path

`TestRunExecutor` implements the **Run**, **Coverage** and **Update Snapshots** profiles.

### 1. Collect

`collectTestsByFile(request, controller)` (`execution/TestCollector.ts`) returns `Map<file, leaf TestItem[]>` for
the requested items (all without `include`), minus `exclude`. Every leaf is marked `started`.

### 2. Group into run contexts

`createRunContexts` groups files by **framework, workspace folder, working directory, config path** and, except for
Bun, **partial or full selection**. Each group is one process.

The name filter applies to the whole process, so a fully selected file must not share one with a partially selected
file (`isPartiallySelected`): only its tests with matching names would run.

### 3. Build the batched arguments

`buildTestArgs(files, testsByFile, framework, additionalArgs, coverage, config, controller)` in
`execution/TestArgumentBuilder.ts` picks a strategy:

| Strategy | Single file, partially selected | Several files or fully selected |
|---|---|---|
| `JestStrategy` | adapter with the joined name pattern `(a\|b\|c)` plus `--json --reporters default --reporters <jest-reporter.cjs>` | all files as escaped regexes, the reporters, `-c` when configured, `-t` only when some file is partial |
| `VitestStrategy` | adapter plus `--reporter=default --reporter=<vitest-reporter.cjs>` | `run <files> --reporter=... [--config] [-t]` |
| `RstestStrategy` | adapter plus `--reporter=junit` | `<files> --reporter=junit [--config] [-t]` |
| `PlaywrightStrategy` | adapter with `-g`; the reporter is passed in `PW_TEST_REPORTER`, as `--reporter` would replace the user's | adapter with all files, `-g` only when some file is partial |
| `NodeTestStrategy` | `--test --test-reporter <node-reporter.mjs> --test-reporter-destination stdout [lcov reporters] --test-name-pattern ^(a\|b)$ <files>` | the same, `--test-name-pattern` only when some file is partial |
| `BunTestStrategy` | `test [-t] --reporter=junit --reporter-outfile=.bun-report.xml [--coverage ...] <files>` | same |
| `DenoTestStrategy` | `test --allow-all [--filter] --junit-path=.deno-report.xml [--coverage=coverage] <files>` | same, `--filter` only when some file is partial |

Coverage adds:

| Framework | Options |
|---|---|
| Jest | `--coverage --coverageReporters=json` |
| Vitest | `--coverage --coverage.reporter json --coverage.reportOnFailure` |
| Rstest | `--coverage` |
| Node.js | `--experimental-test-coverage` and an `lcov` reporter to a temporary file |
| Bun | `--coverage --coverage-reporter=lcov` |
| Deno | `--coverage=coverage` |

### 4. Spawn and stream

`executeTestCommand(command, args, token, tests, run, cwd, env, sessionId)` in `execution/TestProcessRunner.ts`:

- `resolveSpawnCommand` splits a command such as `TZ=UTC node --import tsx` into env, executable and leading args
  (`parseCommandAndEnv`), unquotes the args (`normalizeArgsForNonShellSpawn`) and sets `FORCE_COLOR=true`. The
  executor adds `JSTR_SESSION_ID=<uuid>` for the reporters.
- No shell, except on Windows for a `.cmd`/`.bat` shim.
- stdout is scanned for structured reporter blocks (`extractStructuredMessages`); each `results` block is applied at
  once (`processTestResultsFromParsed`).
- The rest, and stderr, goes to the **Test Results** panel as it arrives. `RunnerOutputStream`
  (`reporting/runnerOutput.ts`) leaves out structured blocks and the `--json` / JUnit reports meant for the
  fallback parsers.
- Above `jestrunner.maxBufferSize` MB on stdout or stderr, the process is killed and all tests fail.
- Cancellation ends the process tree and marks the tests skipped.
- On close without a structured block, the output goes to the fallback parsers. With no output, all tests fail with
  `No output from test runner`; with only stderr that holds no JSON results, they fail with that text.

`settle()` lets only the first of `error`, `close`, cancellation and overflow report.

### 5. Fallbacks and coverage

Back in `TestRunExecutor.runContextProcess`, without structured results, Bun's and Deno's JUnit files are appended
to the output (and deleted), and `processTestResults` picks a parser (see
[Reporters & Result Matching](results.md)).

With coverage, `processCoverageData` reads the report and calls `run.addCoverage` per file (see
[Coverage](coverage.md)). For Bun a stale `coverage/lcov.info` is removed before the run; for Deno
`deno coverage coverage --lcov` converts the profile afterwards.

## Ending the process tree

The started process may be a package manager (`npm test --`) or a shell with the runner below it. On Linux and macOS
it gets its own process group (`detached`); `killProcessTree` sends the group `SIGTERM`, then `SIGKILL` after three
seconds. Windows: see below.

## Windows

The code is in `utils/ShellUtils.ts`, `utils/PathUtils.ts` and `TestProcessRunner.ts`.

**Quoting for the terminal.** `quote()` produces `"..."` with doubled inner quotes. `quoteArgsForTerminal` re-quotes
for the shell in `vscode.env.shell`:

- PowerShell: single quotes (typographic quotes doubled; Windows PowerShell 5.1 also needs inner quotes
  backslash-escaped).
- Git Bash: single quotes. A filter starting with `/` (Deno's `/^name$/`) adds the prefix `MSYS_NO_PATHCONV=1`,
  or it is rewritten to a Windows path.
- cmd.exe: `quoteForCmd` doubles backslashes before quotes and writes `%` outside quotes as `^%`, so `%VAR%` is not
  expanded.

**`.cmd` shims when spawning.** Node refuses to spawn `npx.cmd` without a shell. If `needsWindowsShell` finds the
executable on `PATH` only as `.cmd`/`.bat`, the whole line is quoted with `quoteForCmd` and run with `shell: true`.

**Command line length.** cmd.exe allows 8,191 characters, a direct spawn about 32,000;
`exceedsWindowsCommandLength` checks against 7,500 and 30,000. Jest and Vitest then **drop the file arguments** and
run the project with the name filter (`adjustArgsForWindowsLengthLimit`); the others are **split in halves**
recursively (`runInHalves`).

**Killing.** `child.kill()` only ends `cmd.exe` or the main process; `killProcessTree` uses
`taskkill /pid <pid> /T /F`.

**Paths.** `toRunnerPath` resolves symlinks (keeping mapped network drives), `normalizePath` uses forward slashes
and an upper-case drive letter, and result matching ignores case.

## Logging

`logTestExecution` writes framework, command, test and file count and ESM mode to the **Jest Runner** channel for
every Test Explorer run. `jestrunner.enableDebugLogs` adds the start of the raw output and the parsing steps.
