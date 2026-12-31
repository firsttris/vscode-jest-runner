---
description: >-
  No Run button above a test, the wrong framework, no result, no breakpoint or no coverage: how to find out why and fix it.
---

# Troubleshooting & FAQ

Start with the log; most answers are in it.

## First step: the Jest Runner output channel

1. Set `"jestrunner.enableDebugLogs": true`.
2. Open **View → Output** and choose **Jest Runner**.

The log shows which config and patterns were used for each file, and the command of each Test Explorer run without debugging.

## No CodeLens, no tests in the Test Explorer

The file was not recognized as a test. All three must hold:

1. **It matches the patterns:** those of your framework's config (`testMatch`, `testRegex`, `include`,
   `testDir`), else `jestrunner.defaultTestPatterns`. Exclusions (`testPathIgnorePatterns`, `exclude`,
   `testIgnore`, `roots`) apply too.
2. **A framework is found:** by import, config file, `package.json` dependency or installed binary.
3. **No other tool claims it:** files in a Playwright `testDir` or matching a Cypress `specPattern` are left to
   that tool.

Typical fixes:

| Cause | Fix |
|---|---|
| The [parser cannot read the config](#limits-of-the-config-parser) | Set `jestrunner.disableFrameworkConfig` and `jestrunner.defaultTestPatterns` |
| The tests are in a sub project | Set `jestrunner.projectPath` |
| The framework is only installed globally | Install it in the project |

## The wrong framework runs

- **Imports win over configs:** a file importing `bun:test` is a Bun test, even in a Jest project.
- **A `vite.config.ts` needs a `test` section** to count as Vitest; a `vitest.config.ts` always does.
- **Jest and Vitest config in one folder:** the file patterns decide, and
  [Jest wins a tie](frameworks.md#jest-and-vitest-side-by-side). Give one config explicit `testMatch` /
  `include` patterns, or set `jestrunner.configPath` / `jestrunner.vitestConfigPath` as glob mappings.
- **Only `package.json` dependencies:** the nearest folder above the file with a supported framework wins; within
  one, the order is Vitest, Jest, Bun, Deno, Playwright, Rstest.

## Limits of the config parser

Config files are read, never executed.

**Understood:**

- objects, arrays, strings, numbers, booleans, `null`, `undefined`
- variables declared at the top of the same file, with destructuring, spread, template literals and `+`; `as`
  and `!` are ignored
- `require('./relative/file')` of a local CommonJS file
- `module.exports`, `export default`, `export const`; `exports.x` in a required file
- wrappers such as `defineConfig({...})` and `defineProject({...})`, and functions that return the object; of
  `mergeConfig(a, b)` only the first argument it can read counts
- `__dirname` for `rootDir` / `root`
- JSON and JSONC

**Not understood:** `import` of other files or packages (`import { nxPreset } from '@nx/jest/preset'`), function
calls with logic, conditions, `process.env`, regular expression literals. Then the default patterns usually
apply. See [Config File Parsing](internals/config-parsing.md).

## Tests run, but the Test Explorer shows no result

- A custom reporter or `--silent` in `jestrunner.*RunOptions` can suppress the output; with none at all, the
  tests fail with `No output from test runner`.
- A result that matches no test leaves the test *skipped*.
- A file that fails to load (import error) shows the error on all its tests.

## "Test output exceeded maximum buffer size"

The run printed more than `jestrunner.maxBufferSize` MB and was stopped. Raise the limit or print less
(`--silent`, fewer `console.log`).

## Debugging does not stop at breakpoints

| Framework | Check |
|---|---|
| Jest | Your transformer writes source maps. With your own `jestrunner.jestCommand`, add `--runInBand` to `args` in `jestrunner.debugOptions`. With a `runtimeExecutable` in `jestrunner.debugOptions`, your `runtimeArgs` must start Jest; only the test's arguments are added |
| Vitest | Transformed files need `sourcemap` in the Vite config |
| Bun | The Bun extension is installed |
| Deno | No other process uses port 9229 |
| nvm and friends | The debugger does not run your shell profile: [name the Node binary in the command](recipes.md#node-version-managers-nvm-fnm-volta) |

## Coverage shows nothing

- **Jest, Vitest, Rstest:** `coverage-final.json` must be in `coverageDirectory` / `reportsDirectory`; the log
  prints the path it tried. The Test Explorer adds the `json` reporter itself, even if your
  `coverageReporters` / `coverage.reporter` leaves it out.
- **Vitest:** install `@vitest/coverage-v8` or `@vitest/coverage-istanbul`.
- **Bun, Deno:** `lcov.info` is searched from the test file's folder up to the workspace folder, also in
  `coverage/`.
- Test files and `node_modules` are not shown, on purpose.

## Windows specifics

- Test names with `$`, backticks, `%`, `|` or quotes are quoted for your default terminal shell. After changing
  it, close Jest Runner's terminal: it is reused.
- Test Explorer runs start `npx`, `yarn` and `pnpm` (`.cmd` files) through `cmd.exe`.
- Command lines over about 8,000 characters (cmd.exe) or 30,000 (direct start) are shortened: Jest and Vitest
  drop the file list (then the whole project runs, filtered by name if you selected single tests), other
  frameworks run in several parts.

## FAQ

**Can I use it next to the Jest extension by Orta or the Vitest extension?**
Yes. Jest Runner runs tests only when you ask it to, or in a continuous run you switched on. If two sets of
buttons bother you, turn off `jestrunner.enableCodeLens` or `jestrunner.enableTestExplorer`.

**Why do the command IDs say `runJest` for Vitest and the others?**
The extension started as a Jest runner; the IDs stay so your keybindings keep working. Each command runs the
framework of the current file.

**Does the extension execute my config files?**
No, it only reads them.

**Does it work with SSH, WSL, Dev Containers and Codespaces?**
Yes. It runs where your files are and uses the binaries of that machine.

**How do I run all tests of the project?**
Right-click the root folder in the explorer and choose **Run Tests on Path**, or use the run button at the top of
the Test Explorer.

**Where are the reporter files?**
In `<temp>/vscode-jest-runner-reporters/`, plain JavaScript in your system's temp directory.

## Reporting a bug

Open an [issue](https://github.com/firsttris/vscode-jest-runner/issues/new?template=bug_report.md) with:

- operating system, shell and VS Code version
- test framework and project type (Nx, Next.js, CRA, Vite, ...)
- your `jestrunner.*` settings
- the config file (`jest.config.js`, `vitest.config.ts`, ...)
- the **Jest Runner** output with `enableDebugLogs` on
