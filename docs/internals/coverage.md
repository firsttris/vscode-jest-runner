---
description: >-
  How Jest Runner reads Istanbul JSON and LCOV reports and shows them through the VS Code coverage view.
---

# Coverage

The Test Explorer's **Coverage** profile shows statement, branch and function coverage in the editor gutter and the
coverage view. Jest Runner instruments nothing: it reads the framework's report and converts it to the VS Code
coverage API. The code is `src/coverageProvider.ts` with `src/parsers/lcov-parser.ts`.

## Two report formats

| Format | Frameworks | File | Produced by |
|---|---|---|---|
| Istanbul JSON (`coverage-final.json`) | Jest, Vitest, Rstest | `<coverage dir>/coverage-final.json` | `--coverageReporters=json` (Jest), `--coverage.reporter json --coverage.reportOnFailure` (Vitest), `--coverage` (Rstest) |
| LCOV (`lcov.info`) | Node.js, Bun, Deno | a temporary file (Node.js), `lcov.info` or `coverage/lcov.info` | the `lcov` test reporter (Node.js), `--coverage-reporter=lcov` (Bun), `deno coverage coverage --lcov > lcov.info` run by the executor (Deno) |

Playwright is not supported: the profile shows a message, marks its tests skipped and runs those of other frameworks.

## Finding the report

`readCoverageFromFile(workspaceFolder, framework, configPath?, testFilePath?)`:

- **JSON frameworks**: the coverage directory is, in this order,
  1. `coverageDirectory` / `coverage.reportsDirectory` of the config passed to the run (`parseCoverageDirectory`,
     relative to `rootDir` / `root` and the config's directory),
  2. the same from any config file of the framework in the workspace folder,
  3. `coverage/` next to the config or in the workspace folder.

  A missing or empty (`{}`) file is logged with a hint (`Make sure you have ... configured with JSON reporter`).
- **Bun and Deno**: `findLcovRecursively` walks from the test file's directory (else the config's, else the
  workspace folder) up to the workspace folder, checking `lcov.info` and `coverage/lcov.info`. Relative names in the
  report are resolved against its directory. A stale Bun `coverage/lcov.info` is deleted before the run.
- **Node.js**: the executor reads its temporary file (`readLcovCoverage`, relative to the run's working directory)
  and deletes it.

## Converting

Istanbul JSON is already the internal `CoverageMap` (`statementMap`, `fnMap`, `branchMap` with hit counts `s`, `f`,
`b`). `processLcovRecord` converts LCOV: each `DA` line is a statement, each `FN`/`FNDA` a function, the `BRDA`
entries of a line one branch group.

`convertToVSCodeCoverage(map)` creates a `DetailedFileCoverage` (a `vscode.FileCoverage` with the raw data) per file,
with statement, branch and declaration counts, for `run.addCoverage`. Files under `node_modules` and test files
(`matchesTestFilePattern`) are left out.

When you expand a file, the profile's `loadDetailedCoverage` (wired in `TestController`) calls
`CoverageProvider.loadDetailedCoverage`, converting 1-based Istanbul lines to 0-based positions:

- `vscode.StatementCoverage(count, range)` per statement,
- `vscode.DeclarationCoverage(name, count, range)` per function,
- `vscode.StatementCoverage(max count, range, branches[])` per branch group, with a `vscode.BranchCoverage` per
  location.

## Where the Test Explorer calls it

`TestRunExecutor.runContextProcess` → `processCoverageData(run, workspaceFolder, framework, configPath, firstFile)`
after the results, in a `finally`, so a failed result parse keeps the coverage.

## Terminal coverage

The `coverage` and `current-test-coverage` CodeLens actions and the two coverage commands only add `--coverage` (and
`--collectCoverageFrom` or its equivalent). The framework prints its summary and writes its reports; nothing is read
back.
