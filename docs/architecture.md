---
description: >-
  How Jest Runner is built: entry points, test detection, command building, process execution and result matching.
---

# Architecture

Jest Runner is one VS Code extension host process, bundled by Vite into `dist/extension.js`, with no background
server or test watcher of its own. On a click it builds the command for that file's test framework and runs it;
the Test Explorer also reads the results back. The pages under *Internals* cover each part in detail.

## The big picture

```mermaid
flowchart TB
  subgraph UI["Entry points (VS Code UI)"]
    CL["CodeLens<br/>TestRunnerCodeLensProvider"]
    CMD["Commands & context menus<br/>extension.ts"]
    TE["Test Explorer<br/>TestController"]
  end

  subgraph Detect["Test detection (src/testDetection)"]
    TFC["testFileCache<br/>is this a test file?"]
    FD["frameworkDetection<br/>which framework, which directory?"]
    CP["configParsers<br/>static AST parsing of config files"]
    PM["patternMatching<br/>globs and regexes"]
    CM["CacheManager"]
  end

  subgraph Parse["Test file parsing (src/parsers)"]
    JP["jestParser (Babel)<br/>describe / it / each"]
    NP["nodeTestParser<br/>node:test"]
  end

  subgraph Build["Command building"]
    TRC["TestRunnerConfig<br/>command, cwd, config path"]
    FA["frameworkAdapters<br/>args per framework"]
    TAB["TestArgumentBuilder<br/>batched args per framework"]
    DCP["DebugConfigurationProvider<br/>launch config per framework"]
  end

  subgraph Run["Execution"]
    TM["TerminalManager<br/>sendText to a terminal"]
    TPR["TestProcessRunner<br/>spawn, stream, kill"]
    DBG["vscode.debug.startDebugging"]
  end

  subgraph Results["Results & coverage"]
    REP["reporters (injected)<br/>structured stdout protocol"]
    TRP["testResultProcessor<br/>+ TestMatcher"]
    OP["OutputParser / junitParser / tapParser"]
    COV["coverageProvider<br/>+ lcov-parser"]
  end

  CL --> TFC
  CL --> JP
  CMD --> TRC
  TE --> TFC
  TE --> JP
  TE --> NP
  TFC --> FD --> CP --> PM
  FD --> CM
  TRC --> FD
  CMD -->|TestRunner| FA --> TM
  CMD -->|debug| DCP --> DBG
  TE -->|TestRunExecutor| TAB --> TPR
  TE -->|DebugHandler| DCP
  TPR --> REP --> TRP
  TPR --> OP --> TRP
  TPR --> COV
  TRC --> FA
  TRC --> TAB
```

1. **Entry points** decide *what* to run: the test at the cursor, a file, a folder or selected test items.
2. **Test detection** decides which framework a file belongs to and from which directory it runs. This is why
   the extension works without settings.
3. **Test file parsing** turns a file into `describe` / `it` blocks with line numbers.
4. **Command building** assembles executable, arguments and working directory.
5. **Execution** types the command into a terminal, spawns a process, or starts the debugger.
6. **Results & coverage** (Test Explorer only) match reporter output to test items and convert coverage reports.

## Two run paths

Both share detection, parsing and configuration.

| | Terminal path (CodeLens, commands) | Test Explorer path |
|---|---|---|
| Orchestrator | `TestRunner` | `TestRunExecutor` |
| Scope | one test, one file or one path | any selection across files, packages and frameworks |
| Arguments | `frameworkAdapters` via `TestRunnerConfig.buildTestArgs` | `TestArgumentBuilder` strategies, reusing the adapters for single-file runs |
| Quoting | for the terminal's shell (`quoteArgsForTerminal`) | none, args go to `spawn` (except through `cmd.exe` on Windows) |
| Process | `TerminalManager` reuses terminals | `TestProcessRunner` streams, limits the buffer, kills the tree on cancel |
| Results | you read the terminal | reporters → `testResultProcessor` → `run.passed()` / `run.failed()` |
| Coverage | the framework writes its report | the report is read into the coverage view |
| Debug | `DebugConfigurationProvider` | the same |

To debug, both call `getDebugConfiguration()` and pass the launch configuration to `vscode.debug.startDebugging`.

## What happens when you click "Run" on a test

```mermaid
sequenceDiagram
  participant U as You
  participant E as extension.ts
  participant R as TestRunner
  participant C as TestRunnerConfig
  participant D as testDetection
  participant A as frameworkAdapters
  participant T as TerminalManager

  U->>E: click CodeLens "Run" (argument: full test name pattern)
  E->>R: runCurrentTest(testName)
  R->>R: save the document
  R->>C: getTestCommand(file)
  C->>D: getTestFrameworkForFile(file)
  D-->>C: 'vitest'
  C-->>R: "node /proj/node_modules/vitest/vitest.mjs"
  R->>C: buildTestArgs(file, testName, withQuotes=true)
  C->>C: getVitestConfigPath(file) (only if configured)
  C->>A: vitest adapter
  A-->>R: ["run", "'/proj/src/a.test.ts'", "-t", "'^suite (?:> )?name$'"]
  R->>R: quoteArgsForTerminal(args, vscode.env.shell)
  R->>C: getTestRunCwd(file)
  C-->>R: /proj/packages/web
  R->>T: runCommand(command, {cwd, env, framework})
  T->>T: reuse or create terminal "vitest"
  T-->>U: terminal shows the run
```

The CodeLens passes the test name as a **regular expression**: parent `describe` names joined with spaces,
special characters escaped, `%s` and `$var` replaced by `(.*?)`, and `(\s[\s\S]*)?` appended to a `describe` to
match its children. The adapter anchors it (`^...$`) and passes it with `-t`, `-g`, `--filter` or
`--test-name-pattern`.

## What happens when the Test Explorer runs a folder

```mermaid
sequenceDiagram
  participant V as VS Code Testing API
  participant X as TestRunExecutor
  participant B as TestArgumentBuilder
  participant P as TestProcessRunner
  participant F as test framework process
  participant M as testResultProcessor

  V->>X: runHandler(request)
  X->>X: collectTestsByFile(request) → Map<file, TestItem[]>
  X->>X: createRunContexts(): group by framework, cwd, config, partial/full
  loop one process per context
    X->>B: buildTestArgs(files, testsByFile, framework, coverage)
    B-->>X: args incl. injected reporter
    X->>P: executeTestCommand(command, args, cwd, env {JSTR_SESSION_ID})
    P->>F: spawn
    F-->>P: stdout stream with @@JTR_START::<session>::results::<len>::{json}@@JTR_END::...
    P->>M: processTestResultsFromParsed(json, tests, run)
    M-->>V: run.passed / run.failed / run.skipped per item
    P-->>X: {output, structuredResultsProcessed}
    X->>X: no structured block? → JUnit / TAP / JSON fallback
    X->>X: coverage? → coverageProvider → run.addCoverage()
  end
  X-->>V: run.end()
```

## Design decisions

**Per-file framework detection.** There is no "project framework": imports decide first, the surroundings
second. So Jest and Vitest packages, or Playwright next to unit tests, work in one monorepo. `CacheManager` keeps
the many file system lookups cheap.

**Config files are parsed, not executed.** Running them would need the project's TypeScript loader,
dependencies and environment inside the extension host. See [Config File Parsing](internals/config-parsing.md);
the escape hatch is `jestrunner.disableFrameworkConfig`.

**Results come from injected reporters, not console output**, which differs between versions and mixes with the
program's logs. Reporters for Jest, Vitest, Node.js and Playwright (`jest-reporter.cjs`, `vitest-reporter.cjs`,
`node-reporter.mjs` and Playwright's) are written to the temp directory. They emit framed JSON tagged with a
per-run session id, so concurrent runs never mix. Rstest, Bun and Deno produce JUnit XML. See
[Reporters & Result Matching](internals/results.md).

**One shape for every result.** All parsers produce the Jest `--json` shape (`JestResults` with
`testResults[].assertionResults[]`).

**Batching with care.** As few processes as possible, but a name filter applies to a whole process, so partly
selected files are kept apart from fully selected ones. When a Windows command line gets too long, Jest and
Vitest drop the file list and the others are split in halves. See
[Command Building & Execution](internals/execution.md).

**The terminal path trusts the shell, the spawn path avoids it.** Terminal arguments are quoted for your shell
(PowerShell, cmd.exe, Git Bash, POSIX). Spawned processes get them unquoted; only Windows `.cmd` shims need
`cmd.exe` in between.

## Source layout

```
src/
├── extension.ts, testRunner.ts, TestController.ts, ...   entry points and orchestration
├── testDetection/      framework and test file detection, configParsers/
├── parsers/            test files and runner output
├── execution/          batched arguments and processes of the Test Explorer
├── testController/     run, debug, continuous runs, watchers
├── reporters/          injected reporters
├── reporting/          protocol of the reporters
├── matchers/           result ↔ test item matching
├── debug/              launch configurations
├── cache/, config/     detection caches, settings
├── utils/              paths, shells, arguments, logging
├── test/               unit tests (Jest) with a full vscode mock
└── e2e/                end-to-end tests with the real frameworks
```

Every file is listed in the [Module Reference](internals/module-reference.md).
