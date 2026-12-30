---
description: >-
  How the Jest Runner Test Explorer finds tests, builds the tree, watches files and configs and runs profiles.
---

# Test Explorer

With `jestrunner.enableTestExplorer`, Jest Runner fills the native **Testing** view through a
`vscode.TestController`. The code is `src/TestController.ts`, `src/testDiscovery.ts`, `src/testTree.ts` and
`src/testController/`.

## Lifecycle

`extension.ts` creates the `JestTestController` when the setting is on and a workspace folder exists, and disposes it
when the setting is switched off.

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

Every handler first awaits `ensureTestsDiscovered()`. All but Debug then parse the requested files (`prepareRun`),
since results are reported to test items.

### Continuous runs

`ContinuousRuns` (`testController/ContinuousRuns.ts`) repeats normal runs on save instead of using the runners' watch
modes, so every framework behaves as in any other run.

- It listens to `onDidSaveTextDocument` only: a file watcher would also see what tests and builds write, and loop.
- Saves are collected for 300 ms, and all runs share one queue.
- Parsing replaces test items, so a request is remembered by item ids; moved tests are found by the id without its
  line.

## Discovery

`discoverAllTests()` clears caches and tree, then runs `discoverTests` per workspace folder:

1. `findTestFiles` searches `**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}` (without `**/node_modules/**`) below
   `jestrunner.testSearchDirectories`, else `jestrunner.projectPath`, else the workspace folder, and keeps what
   `testFileCache.isTestFile` accepts. It yields every 50 files, so the extension host does not freeze.
2. `getOrCreateFileTestItem` creates the **folder chain** (`getOrCreateFolderTestItem`) and the **file item**, both
   with the absolute path as id.
3. `parseTestsInFile` parses the file (see [Test File Parsing](test-parsing.md)), and `processTestNodes` adds one
   item per `describe`/`it`: id `<file>:<type>:<line>:<full name>`, label = the cleaned name, `range`, tag `suite`
   or `test`.

Step 3 is not part of the scan: a file is parsed when its item is expanded, before a run that includes it, or when it
is open in an editor. So thousands of files are listed quickly, but the view's text filter only finds tests of parsed
files. The tree is folders → file → describe → test, with no node for the workspace folder.

### Grouping by suite

`jestrunner.testExplorerGrouping` chooses the `TestTree` in `src/testTree.ts`: `folder` (above) or `suite`.

With `suite`, the outer `describe` and `it` items of all files are at the top. Suites with the same title stay
**separate items**, told apart by `description` (the relative path): an item has one `uri`, and results are matched
per file. Without file items:

- files are parsed while they are listed;
- `getSuiteItemsOfFile` remembers each file's items, to replace or remove them and to detect partial selection;
- a file without recognizable tests gets an item of its own, so it can be run.

### Refresh coordination

`refreshAllTests()` runs discoveries one after another, with at most one queued, so a burst of config changes (`npm
install`, branch switch) costs two and they never clear each other's items. `ensureTestsDiscovered()` awaits it
before a run.

## Keeping the tree in sync (`TestFileWatcher`)

The file system watcher belongs to `DetectionWatcher`, which also runs without the Test Explorer and has already
invalidated the [detection caches](test-detection.md#the-caches).

| Event | Action |
|---|---|
| file changed on disk | re-parse if its tests are parsed |
| file created | if it is a test file, create its item |
| file deleted | remove the item from the root and its folder item |
| document opened | if it is a test file not parsed yet, create and parse |
| document saved | if it is a test file, create the item if missing, re-parse |
| extension start, refresh | parse every open test document |

`update` skips a file whose modification time it already parsed, since a save also fires the file watcher.
Re-parsing replaces the file item's children, so ids of moved tests change.

## Re-discovering on config changes (`TestConfigWatcher`)

Owned by `DetectionWatcher`. It clears the caches and triggers `refreshAllTests` when:

- a `jestrunner.*` setting changes;
- a framework config outside `node_modules` is created, changed or deleted: `jest.config.*`, `jest-e2e.json`,
  `package.json`, `vitest.config.*`, `vite.config.*`, `bun.lock(b)`, `deno.json(c)`, `playwright.config.*`,
  `rstest.config.*`;
- a file named in `jestrunner.configPath`, `jestrunner.vitestConfigPath` (string or mapping values) or
  `jestrunner.playwrightConfigPath` is created, changed or deleted.

Installing a dependency changes `package.json`, so a new framework is picked up without reloading the window.

## Running

See [Command Building & Execution](execution.md#the-test-explorer-path) and
[Reporters & Result Matching](results.md).

## Debugging (`DebugHandler`)

One debug session, for the **first requested file**. Its requested tests are combined into one name pattern
(`toTestItemsNamePattern`, anchored as `^a works$` for `node:test`); a file or folder request runs the whole file.
`TestRunnerConfig.getDebugConfiguration(file, name)` builds the launch configuration (see
[Debugging](debugging.md)).

## Coverage

The Coverage profile is a run with `collectCoverage = true`; see [Coverage](coverage.md).

## IDs and labels, and why they matter

- Folder and file ids are absolute paths. `TestCollector.findFileItem` walks up from a leaf to the item with the
  file path to count its leaves (partial selection).
- Test ids hold the **full name**, from which `toTestItemNamePattern` builds `-t`: the filter uses the real name even
  if the label was cleaned (`Foo.prototype.bar.name` → `bar`) or the item is an `each` row.
- `TestMatcher` compares labels with result titles; parent labels are the ancestor titles.
