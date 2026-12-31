---
description: >-
  CodeLens actions, Test Explorer, menus, commands, keyboard shortcuts, watch mode, snapshots and coverage in Jest Runner.
---

# Running & Debugging Tests

Run or debug a test from above its line, from the Test Explorer, from a context menu or from the keyboard.

## CodeLens actions

Every `describe`, `it` and `test` has **Run** and **Debug** above it. An action on a `describe` runs all tests
inside. Choose the actions with `jestrunner.codeLens`:

```json title="settings.json"
"jestrunner.codeLens": ["run", "debug", "watch", "coverage"]
```

| Option | Label | What it does |
|---|---|---|
| `run` | Run | Runs the test in the terminal, filtered by name (`-t` or the framework's equivalent) |
| `debug` | Debug | The same in the VS Code debugger |
| `watch` | Run --watch | Re-runs on every save (`--watch`) |
| `coverage` | Run --coverage | Adds `--coverage` |
| `current-test-coverage` | Run --coverage (file under test) | Coverage of the file under test only: `foo.test.ts` collects from `**/foo.ts`, or from the folder if there is no such file. Node.js needs 22.5 or newer |

Set `"jestrunner.enableCodeLens": false` to hide them. A dynamic name such as
`it(MyClass.prototype.method.name, ...)` is filtered as `method`.

### Parameterized tests

```typescript
it.each([
  ['apple', 5],
  ['banana', 6],
])('returns the length of %s', (fruit, length) => {
  expect(fruit.length).toBe(length);
});
```

For `it.each`, `test.each` and `describe.each` you get one menu: **Run All** plus one entry per row, with `%s`,
`%i`, `%d`, `%f`, `%j`, `%#`, `$name` and `$obj.prop` filled in. The table must be written in the file (directly
or in a variable); otherwise one **Run** matches all rows.

## Test Explorer

Switch it on with `"jestrunner.enableTestExplorer": true` and open the **Testing** view. Every folder, file,
`describe` and test has run, debug and coverage buttons; a failure shows its message at the failing line.

| Profile | What it does |
|---|---|
| **Run** | Runs the selection in the background, with result and duration per test |
| **Debug** | Debugs the first selected test or file |
| **Coverage** | Shows [coverage](#coverage) in the editor |
| **Update Snapshots** | Runs with `-u` or the equivalent, see [Snapshots](#snapshots) |

- Tests appear in a file once you expand, run or open it, so the view's filter finds tests only from then on.
- `"jestrunner.testExplorerGrouping": "suite"` shows the outer `describe` blocks instead of folders and files,
  each with its file name. All test files are then read at the start.
- The tree follows your changes to test files, configs and `jestrunner.*` settings.

### Continuous run

Click the eye icon on a test, file or folder, or in the toolbar, to re-run it on every save until you turn it off:

- Saving a test file runs its watched tests.
- Saving another source file (JavaScript, TypeScript, JSON, Vue, Svelte, Astro) runs **all** watched tests of
  the workspace folder. In a large project, watch only the folder or file you work on.
- Turning it on runs nothing yet. Changes from outside the editor (git checkout, generated files) do not count,
  and a renamed test has to be turned on again.

## Context menus and commands

- **In a test file** (right-click): **Run Test** and **Debug Test** run the test at the cursor, or the selected
  text as test name.
- **In the explorer** (right-click a folder or test file): **Run Tests on Path** and **Debug Tests on Path**.
  A folder uses its own framework, or the nearest one above it.

> [!NOTE]
> For files the explorer menu appears only for names like `cart.test.ts`, `cart_test.ts`, `app.e2e-spec.ts` or
> scripts below `__tests__`. With another `testMatch`, use the editor menu or run the folder.

The **Command Palette** (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>)
lists these as **Jest Runner: Run Test** and so on. They work for every framework; the IDs keep their old `Jest`
names.

| Command | ID | Runs |
|---|---|---|
| Run Test | `extension.runJest` | Test at the cursor |
| Debug Test | `extension.debugJest` | Test at the cursor, in the debugger |
| Run Test File | `extension.runJestFile` | Whole file |
| Run Test File in Watch Mode | `extension.runJestFileWithWatchMode` | Whole file with `--watch` |
| Run Test File with Coverage | `extension.runJestFileWithCoverage` | Whole file with `--coverage` |
| Run Test in Watch Mode | `extension.watchJest` | Test at the cursor with `--watch` |
| Run Test with Coverage | `extension.runJestCoverage` | Test at the cursor with `--coverage` |
| Run Test and Update Snapshots | `extension.runJestAndUpdateSnapshots` | Test at the cursor with `-u` |
| Run Previous Test | `extension.runPrevJest` | The last terminal or debug run again |
| Run Tests on Path | `extension.runJestPath` | The path chosen in the explorer, else the file in the editor |
| Debug Tests on Path | `extension.debugJestPath` | The same, in the debugger |

## Keyboard shortcuts

There are no default keybindings. Open **Preferences: Open Keyboard Shortcuts (JSON)** and add, for example:

```json title="keybindings.json"
{ "key": "alt+1", "command": "extension.runJest" },
{ "key": "alt+2", "command": "extension.debugJest" },
{ "key": "alt+3", "command": "extension.watchJest" },
{ "key": "alt+4", "command": "extension.runPrevJest" }
```

## Watch mode

**Run --watch** or **Run Test in Watch Mode** keeps the terminal open and re-runs on each save.

Playwright has no watch mode: the action is left out and the command shows a message. Use a
[continuous run](#continuous-run) instead.

## Snapshots

**Run Test and Update Snapshots** updates them for the test at the cursor, the **Update Snapshots** profile for
any selection.

- **Node.js:** adds `--test-update-snapshots`. Needs Node.js 22.13, or 22.3 with `--experimental-test-snapshots`.
- **Deno:** adds `-- --update`, which works for `assertSnapshot` of `@std/testing/snapshot`. For the built-in `t.assertSnapshot()` run
  `deno test -u` in a terminal.

## What each framework supports

| Action | Jest | Vitest | Rstest | Node.js | Bun | Deno | Playwright |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Watch | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| Update snapshots | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Coverage | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| Coverage of the file under test | ✅ | ✅ | ✅ | ✅ | — | — | — |

Unsupported actions are left out or show a message. Your own `*RunOptions` are always passed on as they are.

## Coverage

Use the **Coverage** profile of the Test Explorer (shield icon) to see covered lines in the editor. The
`coverage` and `current-test-coverage` actions and the commands **Run Test with Coverage** and **Run Test File
with Coverage** only run with coverage in the terminal; the framework writes its usual report.

| Framework | You need | Report that is read |
|---|---|---|
| Jest | nothing | `coverage-final.json` in `coverageDirectory` |
| Vitest | `@vitest/coverage-v8` or `@vitest/coverage-istanbul`, and `coverage.provider` set | `coverage-final.json` in `reportsDirectory` |
| Rstest | nothing | `coverage-final.json` in `reportsDirectory` |
| Node.js | nothing | `lcov` report in a temporary file |
| Bun | nothing | `coverage/lcov.info` |
| Deno | nothing | `deno coverage --lcov` after the run |
| Playwright | not supported, its tests are skipped with a message | — |

Without a directory in the config, `coverage/` next to it or in the workspace folder is read. Test files and
`node_modules` are not shown. More: [Coverage](internals/coverage.md).

## Where the output goes

- **Terminal runs:** a terminal named after the framework (`jest`, `vitest`, ...). Runs with the same framework,
  folder and environment share it; up to five are kept. A running watch keeps its terminal, so other runs open a
  new one. Without VS Code's shell integration, close that terminal when you end the watch.
  `"jestrunner.preserveEditorFocus": true` keeps the cursor in the editor.
- **Test Explorer runs:** the **Test Results** panel, `console.log` included.
- **Jest Runner's own messages** (errors, Test Explorer commands): the **Jest Runner** output channel; parsed
  configs too with `"jestrunner.enableDebugLogs": true`.
