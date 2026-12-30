---
description: >-
  CodeLens actions, Test Explorer, menus, commands, keyboard shortcuts, watch mode, snapshots and coverage in Jest Runner.
---

# Running & Debugging Tests

Jest Runner offers the same actions through several entry points. Pick the one that fits how you work.

## CodeLens actions

Above every `describe`, `it` and `test` in a test file, Jest Runner shows inline actions. By default these are
**Run** and **Debug**. The setting `jestrunner.codeLens` chooses which actions appear:

| Option | Label | What it runs |
|---|---|---|
| `run` | Run | The test, with `-t "<full name>"` (or the framework's equivalent) in the terminal |
| `debug` | Debug | The same, as a VS Code debug session |
| `watch` | Run --watch | The test with `--watch`, so it re-runs on every save |
| `coverage` | Run --coverage | The test with `--coverage` |
| `current-test-coverage` | Run --coverage (file under test) | The test with coverage limited to the file under test: `foo.test.ts` collects from `**/foo.ts`, or from the folder when no such file exists. Vitest and Rstest get `--coverage.include`, Node.js `--test-coverage-include` (22.5 or newer) |

```json title="settings.json"
"jestrunner.codeLens": ["run", "debug", "watch", "coverage"]
```

The action on a `describe` runs every test inside it: the name filter is extended with a suffix that also
matches the nested test names. A test with a dynamic name such as `it(MyClass.prototype.method.name, ...)`
becomes a filter for `method`.

### Parameterized tests

`it.each`, `test.each` and `describe.each` are expanded when the table is a literal in the file (or a variable
defined in the file). For a table with three rows you get one CodeLens with a menu: **Run All** plus one entry
per row, with `%s`, `%i`, `%d`, `%f`, `%j`, `%#`, `$name` and `$obj.prop` already substituted. A test whose table
cannot be resolved statically still gets a single **Run** that matches all rows with a wildcard.

```typescript
it.each([
  ['apple', 5],
  ['banana', 6],
])('returns the length of %s', (fruit, length) => {
  expect(fruit.length).toBe(length);
});
```

Set `"jestrunner.enableCodeLens": false` to hide the actions when you only use the Test Explorer. Both
settings apply at once, without reloading the window.

## Test Explorer

With `"jestrunner.enableTestExplorer": true` the **Testing** view shows a tree: folders, files, `describe`
blocks and tests. In a multi-root workspace the tests of all workspace folders share this tree. Each node has run, debug and coverage buttons; failures show their message at
the failing line in the editor (Jest, Vitest and `node:test` comparisons as a diff of expected and actual), and a file that fails to even load (an import error) shows the error on all of
its tests instead of leaving them silently skipped.

The tests of a file are read when you expand it, run it or open it in the editor, which keeps large projects fast.
The filter box of the view therefore finds file names at once, but the tests of a file only from then on.

With `"jestrunner.testExplorerGrouping": "suite"` the view starts with the outer `describe` blocks (and tests
outside of any) of all files, without folders and files. Suites with the same title stay separate entries, with the
file shown next to the title. The titles are only known once a file is read, so all test files are read at the
start.

Profiles in the view:

| Profile | What it does |
|---|---|
| **Run** | Runs the selected tests in the background and reports pass, fail, skip and duration per test |
| **Debug** | Starts a debug session for the first selected test (or file) |
| **Coverage** | Runs with coverage and feeds the result into the VS Code coverage view and the editor gutter |
| **Update Snapshots** | Runs with `-u`, or the framework's equivalent (see [Snapshots](#snapshots)) |

**Continuous run** (the eye icon next to the run button of a test, file or folder, or in the toolbar for all
tests) repeats the **Run** profile whenever you save a file, for every framework, until you turn it off:

- Saving a test file runs its watched tests.
- Saving another source file (JavaScript, TypeScript, JSON, Vue, Svelte, Astro) runs all watched tests of the
  workspace folder, because any of them may depend on it. In a large project turn it on for the folder or file you
  work on.
- Runs do not overlap: saves during a run start one more run after it.
- Turning it on does not run anything yet. Changes from outside the editor (a git checkout, generated files) do not
  count, and a watched test that you rename has to be turned on again.

The tree is kept up to date: saving a test file re-parses it, creating or deleting a file adds or removes it,
and a change to any `jest.config.*`, `vitest.config.*`, `playwright.config.*`, `rstest.config.*`, `deno.json`
or `bun.lock` (or to a `jestrunner.*` setting) re-discovers the whole workspace.

!!! info "Several frameworks in one run"
    A run may contain Vitest files from one package and Jest files from another. Jest Runner groups the files by
    framework, workspace folder, working directory and config, and starts one process per group. Partially selected files (some
    tests of a file) and fully selected files are run in separate processes, so a name filter never hides tests
    of a fully selected file.

## Context menus and commands

**Editor context menu** (right-click inside a test file): **Run Test** and **Debug Test** run the test at the
cursor. If you select text first, the selection is used as the test name.

**Explorer context menu** (right-click a folder or test file): **Run Tests on Path** and **Debug Tests on Path**
run everything below that path. The menu knows only the file name, not your config, so for files it shows them for
names such as `cart.test.ts`, `cart_test.ts` or `app.e2e-spec.ts` and for scripts below `__tests__`. For a test
file with another name (a custom `testMatch`), open it and use the editor menu or the Command Palette, or run its
folder.

For a folder the framework is the one of the folder itself or, if it has none, of the nearest folder above, so
`packages/web` with a Vitest config runs Vitest even when the root uses Jest.

**Command Palette** (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>):

| Command | ID | Description |
|---|---|---|
| Run Test | `extension.runJest` | Test at the cursor |
| Debug Test | `extension.debugJest` | Test at the cursor, in the debugger |
| Run Test File | `extension.runJestFile` | Whole file |
| Run Test File in Watch Mode | `extension.runJestFileWithWatchMode` | Whole file with `--watch` |
| Run Test File with Coverage | `extension.runJestFileWithCoverage` | Whole file with `--coverage` |
| Run Test in Watch Mode | `extension.watchJest` | Test at the cursor with `--watch` |
| Run Test with Coverage | `extension.runJestCoverage` | Test at the cursor with `--coverage` |
| Run Test and Update Snapshots | `extension.runJestAndUpdateSnapshots` | Test at the cursor with `-u` |
| Run Previous Test | `extension.runPrevJest` | Repeats the last terminal or debug run |
| Run Tests on Path | `extension.runJestPath` | The path chosen in the explorer, else the file in the editor |
| Debug Tests on Path | `extension.debugJestPath` | The same, in the debugger |

The palette lists them as **Jest Runner: Run Test** and so on. Each command works for every supported framework:
the framework of the current file decides which binary runs. The IDs keep their historic `Jest` names, so existing
keybindings keep working.

## Keyboard shortcuts

Jest Runner ships without default keybindings. Open **Preferences: Open Keyboard Shortcuts (JSON)** and add,
for example:

```json title="keybindings.json"
{ "key": "alt+1", "command": "extension.runJest" },
{ "key": "alt+2", "command": "extension.debugJest" },
{ "key": "alt+3", "command": "extension.watchJest" },
{ "key": "alt+4", "command": "extension.runPrevJest" }
```

## Watch mode

**Run --watch** (CodeLens) or **Run Test in Watch Mode** (command) passes `--watch` to Jest or Vitest, and the
terminal stays open re-running the test on each save. For Vitest the `run` sub-command is left out so that
Vitest's own watch mode takes over. Rstest, Bun, Deno and Node.js get `--watch` as well. Playwright has no watch
mode on the command line: its CodeLens is left out, and the command shows a message instead of running.

In the Test Explorer, a **continuous run** does the same for every framework, Playwright included; see
[above](#test-explorer).

## Snapshots

**Run Test and Update Snapshots** adds `-u` to the run of the test at the cursor; the **Update Snapshots**
profile of the Test Explorer does the same for any selection. Node.js gets `--test-update-snapshots` (Node.js
22.13 or newer, before that also with `--experimental-test-snapshots` from 22.3), Deno `-- --update`, which
`assertSnapshot` of `@std/testing/snapshot` reads. Snapshots of Deno's built-in `t.assertSnapshot()` need `deno
test -u` in a terminal.

## What each framework supports

| Action | Jest | Vitest | Rstest | Node.js | Bun | Deno | Playwright |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Watch | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| Update snapshots | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Coverage | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| Coverage of the file under test | ✅ | ✅ | ✅ | ✅ | — | — | — |

A CodeLens for an unsupported action is left out; a command shows a message instead of starting the runner with
an option it rejects. Your own `*RunOptions` are always passed on as they are.

## Coverage

Coverage has three entry points that all end in the same place, the VS Code coverage view:

- the **Coverage** profile in the Test Explorer (the shield icon),
- the `coverage` and `current-test-coverage` CodeLens actions,
- the commands **Run Test with Coverage** and **Run Test File with Coverage**.

The CodeLens and command variants only pass `--coverage` to the terminal; the framework writes its usual
report. The Test Explorer profile additionally reads the report back and shows it inline.

What each framework needs for the inline view:

| Framework | Prerequisite | Report that is read |
|---|---|---|
| Jest | none | `coverage-final.json` in `coverageDirectory` (JSON reporter is added to the run) |
| Vitest | `@vitest/coverage-v8` or `@vitest/coverage-istanbul` installed and `coverage.provider` set | `coverage-final.json` in `reportsDirectory` (JSON reporter is added, also on failure) |
| Rstest | none | `coverage-final.json` in `reportsDirectory` |
| Node.js | none, `--experimental-test-coverage` is added | a temporary file written by the `lcov` reporter |
| Bun | none, `bun test --coverage --coverage-reporter=lcov` | `coverage/lcov.info` |
| Deno | none | `deno coverage --lcov`, converted after the run |
| Playwright | not supported: its tests are skipped with a message | — |

The report directory is read from the config file when set, otherwise `coverage/` next to the config or in the
workspace folder. Test files and `node_modules` are left out of the view. See [Coverage](internals/coverage.md)
for the mechanics.

## Where the output goes

Terminal runs (CodeLens, context menu, commands) show the full output of the test runner in a terminal named
`jest` or `vitest`. Runs with the same framework, working directory and environment share a terminal, and up to
five terminals are kept. A terminal with a running watch is never closed or typed into: other runs open a new one.
Without VS Code's shell integration Jest Runner cannot see that you ended a watch and leaves its terminal alone until
you close it. With `"jestrunner.preserveEditorFocus": true` the terminal opens without stealing focus.

Test Explorer runs show the runner output, `console.log` included, live in the **Test Results** panel. Diagnostics from Jest Runner itself,
such as which config was parsed or which command was started, go to the **Jest Runner** output channel; set
`"jestrunner.enableDebugLogs": true` for the verbose version.
