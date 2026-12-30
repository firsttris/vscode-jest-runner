---
description: >-
  How the Jest Runner Test Explorer finds tests, builds the tree, watches files and configs and runs profiles.
---

# Test Explorer

With `jestrunner.enableTestExplorer`, Jest Runner registers a `vscode.TestController` and fills the native
**Testing** view. The code is `src/TestController.ts`, `src/testDiscovery.ts`, `src/testTree.ts` and the helpers in
`src/testController/`.

## Lifecycle

`extension.ts` creates the `JestTestController` when the setting is on and a workspace folder exists, and
disposes it when the setting is switched off. The constructor wires up:

```mermaid
flowchart TB
  TC["JestTestController<br/>vscode.tests.createTestController('jestVitestTestController')"]
  TC --> RP["run profiles<br/>Run · Debug · Coverage · Update Snapshots"]
  TC --> RH["resolveHandler → ensureTestsDiscovered,<br/>or parse the expanded file"]
  TC --> TRE["TestRunExecutor<br/>Run, Coverage"]
  TC --> DH["DebugHandler<br/>Debug"]
  TC --> FW["TestFileWatcher<br/>files created / changed / deleted / opened / saved"]
  DW["DetectionWatcher (from extension.ts)<br/>invalidates the caches"] --> FW
  DW -->|"config files and settings → refreshAllTests"| TC
  TC --> CP["CoverageProvider"]
```

| Profile | Kind | Handler | Default |
|---|---|---|---|
| Run | `Run` | `TestRunExecutor.runHandler`; for a continuous run `ContinuousRuns.start` | yes |
| Debug | `Debug` | `DebugHandler.debugHandler` | yes |
| Coverage | `Coverage` | `TestRunExecutor.coverageHandler`, with `loadDetailedCoverage` for the inline details | yes |
| Update Snapshots | `Run` | `TestRunExecutor.runHandler` with `['-u']`, translated per framework | no |

Every handler first awaits `ensureTestsDiscovered()`, so a run requested before the first scan (or during a
refresh) sees all files. All but Debug then parse the requested files that are not parsed yet (`prepareRun`),
since results are reported to the items of the tests. Debug starts a whole file without needing its tests.

### Continuous runs

`ContinuousRuns` (`testController/ContinuousRuns.ts`) repeats normal runs on save instead of keeping the watch
processes of the runners alive, so results, cancellation and all frameworks work as in any other run. It listens to
`onDidSaveTextDocument` only: a file watcher would also see what tests and builds write and loop. Saves are
collected for 300 ms, which also lets `TestFileWatcher` parse the file first, and all runs go through one queue.
Parsing replaces the test items, so a request is remembered by item ids, and tests that moved to another line are
found by the id without its line.

## Discovery

`discoverAllTests()` clears all caches and the tree, then runs `discoverTests` for each workspace folder:

1. `findTestFiles` scans with `vscode.workspace.findFiles('**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}', '**/node_modules/**')`
   below each directory of `jestrunner.testSearchDirectories` (else `jestrunner.projectPath`, else the workspace
   folder), and keeps the files for which
   `testFileCache.isTestFile` is true. The check runs in batches of 50 with a `setImmediate` yield in between,
   so a large workspace does not freeze the extension host.
2. For each test file, `getOrCreateFileTestItem` creates the **folder chain** (`getOrCreateFolderTestItem`,
   one item per directory level, id = absolute path) and the **file item** (id = absolute path, label = base
   name).
3. `parseTestsInFile` parses the file (see [Test File Parsing](test-parsing.md)), sets
   `canResolveChildren = false`, and `processTestNodes` adds one item per `describe`/`it`: id
   `<file>:<type>:<line>:<full name>`, label = the (cleaned) name, `range` from the node position, tag `suite` or
   `test`. Children are nested under their `describe`.

Step 3 is not part of the scan. A file item starts with `canResolveChildren = true`, and its tests are parsed when
the item is expanded (`resolveHandler`), before a run that includes it, and for files open in an editor, so that their
run buttons show. A project with thousands of test files is therefore listed without parsing them.

The tree is therefore: folders → file → describe → test, with no node for the workspace folder itself. The text
filter of the Testing view only finds tests of files that have been parsed.

### Grouping by suite

`jestrunner.testExplorerGrouping` chooses one of two `TestTree`s in `src/testTree.ts`; discovery and
`TestFileWatcher` only talk to that interface. The one above is `folder`.

With `suite`, the outer `describe` and `it` items of all files are the top-level items. Their ids are the same and
start with the file path, so suites with the same title in two files stay **separate items**, told apart by
`description` (the relative path). They are not merged because an item has one `uri`, and results are matched per
file. There is no file item, so:

- files are parsed while they are listed, as nothing could be shown before,
- `getSuiteItemsOfFile` remembers the items of each file, to replace or remove them, and to tell whether a run
  covers the whole file (`isPartiallySelected`),
- a file without recognizable tests gets an item of its own, so that it can be run.

### Refresh coordination

`refreshAllTests()` serializes discoveries: a refresh requested while one is running is queued, and a second
request while one is queued returns the queued promise. A burst of config changes (an `npm install` touching
many files, a branch switch) therefore costs at most two full discoveries, and two discoveries never clear
each other's items mid-way. `ensureTestsDiscovered()` awaits a running or queued refresh before a run.

## Keeping the tree in sync (`TestFileWatcher`)

The file system watcher belongs to `DetectionWatcher`, which runs without the Test Explorer too and has already
invalidated the [detection caches](test-detection.md#the-caches) when these handlers run.

| Event | Action |
|---|---|
| file changed on disk | if it has an item with parsed tests, re-parse (`update`) |
| file created | if it is a test file, create its item |
| file deleted | remove the item from the root and from its folder item |
| document opened | if it is a test file not parsed yet, create and parse |
| document saved | create the item if missing, re-parse |
| extension start, refresh | parse every open test document |

`update` compares the file's modification time with the one it last parsed: a save fires both the save event
and the file system watcher, and the second one finds the file unchanged and does nothing. Re-parsing replaces
the file item's children, so ids of moved tests change and VS Code updates the view.

## Re-discovering on config changes (`TestConfigWatcher`)

Owned by `DetectionWatcher`. Fires `onDidChange` (→ caches cleared, then `refreshAllTests`) when:

- a `jestrunner.*` setting changes,
- any file matching `**/<config file>` of any framework (`frameworkDefinitions.testFrameworks[].configFiles`,
  that is `jest.config.*`, `package.json`, `vitest.config.*`, `vite.config.*`, `bun.lock`, `deno.json`,
  `playwright.config.*`, `rstest.config.*`) is created, changed or deleted outside `node_modules`,
- a file named in `jestrunner.configPath` or `jestrunner.vitestConfigPath` (string or mapping values) is
  created, changed or deleted; these watchers are rebuilt when the settings change.

Because `package.json` is among the config files, installing a dependency triggers a refresh, which is how a
freshly added framework is picked up without reloading the window.

## Running

See [Command Building & Execution](execution.md#the-test-explorer-path) for `TestRunExecutor`, and
[Reporters & Result Matching](results.md) for how states come back. In short: collect leaves per file, group
into contexts by framework / cwd / config / selection, one process per context, stream results, add coverage.

## Debugging (`DebugHandler`)

The debug profile walks the requested items breadth-first, skips excluded ones, descends into containers and
**debugs the first leaf it reaches** (a debug session is one process; several tests would need several
sessions). The name pattern comes from the item id (`toTestItemNamePattern`), the launch configuration from
`TestRunnerConfig.getDebugConfiguration(file, name)` (see [Debugging](debugging.md)), and
`vscode.debug.startDebugging(workspaceFolder, config)` starts it. Debugging a file item passes no name, so the
whole file runs. For `node:test` the pattern is anchored here (`^a works$`).

## Coverage

The Coverage profile runs like Run with `collectCoverage = true`. After the process, `processCoverageData`
asks `CoverageProvider` for a `CoverageMap`, converts it to `DetailedFileCoverage` objects (a
`vscode.FileCoverage` subclass carrying the raw data) and adds them to the run. When the user opens a file in
the coverage view, VS Code calls the profile's `loadDetailedCoverage`, which turns the raw statement, branch
and function maps into `vscode.StatementCoverage`, `BranchCoverage` and `DeclarationCoverage` ranges. See
[Coverage](coverage.md).

## IDs and labels, and why they matter

- Folder and file ids are absolute paths. `TestCollector.findFileItem` walks up from a leaf to the item whose
  id is the file path to count the file's leaves for the partial-selection check.
- Test ids embed the type, the line and the **full name** (ancestors included). `toTestItemNamePattern`
  extracts that name to build the `-t` pattern, so the filter uses the real name even when the label was
  cleaned (`Foo.prototype.bar.name` → `bar`) or the item is an `each` row.
- Labels are what `TestMatcher` compares with result titles; parent labels are the ancestor titles.
