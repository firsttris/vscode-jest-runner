---
description: >-
  How Jest Runner detects, runs and debugs Jest, Vitest, Playwright, Rstest, Bun, Deno and Node.js tests, and what it reads.
---

# Supported Test Frameworks

Jest Runner picks the framework for each test file on its own. Look up here what it detects, what it reads from
your config and what it runs. Internals: [Test Detection](internals/test-detection.md) and
[Command Building & Execution](internals/execution.md).

## At a glance

| | Jest | Vitest | Playwright | Rstest | Bun ¹ | Deno | Node.js |
|---|---|---|---|---|---|---|---|
| Run (terminal) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Run (Test Explorer) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Debug | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Coverage in the editor | ✅ | ✅ | — | ✅ | ✅ | ✅ | ✅ |
| Test name filter | `-t` | `-t` | `-g` | `-t` | `-t` | `--filter` | `--test-name-pattern` |
| Default command | `node <jest.js>` ² | `node <vitest.mjs>` ² | `npx playwright` | `node <rstest.js>` ² | `bun` | `deno` | `node` |
| Config file read | `jest.config.*`, `package.json` | `vitest.config.*`, `vite.config.*` | `playwright.config.*` | `rstest.config.*` | — | `deno.json(c)` | — |

¹ Debugging Bun tests needs the [Bun for Visual Studio Code](https://marketplace.visualstudio.com/items?itemName=Oven.bun-vscode) extension.

² The package installed in the project. If none is found: `pnpm exec`, `yarn` or `npx --no-install` with the name, depending on the lockfile.

To change what runs, use the `jestrunner.*Command` settings (not for Bun and Deno), `*RunOptions` and
`*DebugOptions`: see the [Settings Reference](configuration.md).

> [!WARNING]
> Config files are read, not executed. If yours is computed at runtime, set `jestrunner.disableFrameworkConfig`
> and list your test globs in `jestrunner.defaultTestPatterns`. See
> [what the parser understands](troubleshooting.md#limits-of-the-config-parser) and
> [Config File Parsing](internals/config-parsing.md).

## Jest

**Detected by** any of:

- a `jest.config.js|ts|json|cjs|mjs|cts|mts` or `jest-e2e.json` next to or above the test file
- a `jest` key or dependency in `package.json`
- an installed `jest` binary

With a Jest and a Vitest config in one folder, see [Jest and Vitest side by side](#jest-and-vitest-side-by-side).

**Read from the config:**

| Option | Used for |
|---|---|
| `rootDir` | Base for the patterns; `__dirname` works |
| `roots` | Only files below these folders count |
| `testMatch` | Globs of test files (`<rootDir>` is replaced) |
| `testRegex` | Regular expressions of test files; wins over the default globs |
| `testPathIgnorePatterns` | Regular expressions that exclude files |
| `projects` | Paths of config files or inline objects; globs, folders and `<rootDir>` in the paths are not resolved |
| `coverageDirectory` | Where `coverage-final.json` is read from |

```javascript title="jest.config.js"
module.exports = {
  rootDir: '.',
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: ['**/?(*.)+(spec|test).ts?(x)'],
  testPathIgnorePatterns: ['/node_modules/', '/fixtures/'],
  coverageDirectory: 'reports/coverage',
};
```

- **Run:** `<jest> <file regex> [-c <config>] [-t '<name>'] [runOptions]`. `-c` is only passed with
  `jestrunner.configPath` or `jestrunner.useNearestConfig`; otherwise Jest finds its config itself.
- **Debug:** adds `--runInBand` (not with your own `jestrunner.jestCommand`) and merges
  `jestrunner.debugOptions`. `jestrunner.enableESM` adds `--experimental-vm-modules` to `NODE_OPTIONS`.
- **Coverage:** adds `--coverage --coverageReporters=json` and reads `coverage-final.json` from
  `coverageDirectory` or `coverage/`.

## Vitest

**Detected by** any of:

- a `vitest.config.js|ts|mjs|mts|cjs|cts`
- a `vite.config.*` with a `test` section or `projects`
- a `vitest` dependency or binary

A `vitest.workspace.*` file is not read; list its projects under `test.projects` instead.

**Read from the config:**

| Option | Used for |
|---|---|
| `root` | Base folder; `__dirname` works |
| `test.dir` | Folder to search for tests, relative to the config |
| `test.include` | Globs of test files |
| `test.exclude` | Globs that exclude files |
| `test.projects` | Paths of config files or inline objects |
| `test.coverage.reportsDirectory` | Where `coverage-final.json` is read from |

```typescript title="vitest.config.ts"
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    dir: 'src',
    include: ['**/*.{test,spec}.{ts,tsx}'],
    exclude: ['**/e2e/**'],
    coverage: { provider: 'v8' },
  },
});
```

- **Run:** `<vitest> run <file> [--config <config>] [-t '<name>'] [runOptions]`. With `--watch`, `run` is left
  out. `jestrunner.vitestRunOptions` falls back to `jestrunner.runOptions`.
- **Versions:** results work with Vitest 2 to 5. The name filter matches both the `suite test` format of
  Vitest 4 and the `suite > test` format of Vitest 5.
- **Debug:** merges `jestrunner.vitestDebugOptions`.
- **Coverage:** needs a coverage provider package. Adds
  `--coverage --coverage.reporter json --coverage.reportOnFailure`, so a failing run still reports.

## Playwright

**Detected by** an import of `@playwright/test`, or else by a `playwright` dependency in `package.json`, an
installed `playwright` binary or a `playwright.config.ts|js|mjs|cjs` in the workspace root.

A file in a config's `testDir` is never treated as a Jest or Vitest test. `jestrunner.disablePlaywright: true`
switches Playwright off.

**Read from the config** (set `jestrunner.playwrightConfigPath` for one in another place):

- `testDir`, default `tests`
- `testMatch`: a glob or array of globs. A regular expression literal cannot be read; the default patterns apply.
- `testIgnore`

**Run:** `npx playwright test [-g '<name>'] [runOptions] <file>`, or `jestrunner.playwrightCommand`.
`test.describe` and its variants (`.parallel`, `.serial`, `.only`, `.skip`, `.fixme`, `.fail`) are recognized;
`test.step` is not a test of its own. Debugging adds `--workers=1`.

**In the Test Explorer:**

- The reporters of your config keep running.
- A test that fails in one project (browser) fails; the message names the project.
- A test that passes on a retry counts as passed.
- Coverage is not supported.

## Rstest

**Detected by** an import of `@rstest/core` or `rstest`, or an `rstest.config.mjs|ts|js|cjs|mts|cts` above the
file. Tests run from the nearest folder that has Rstest installed or configured.

**Read from the config:** `root` (`__dirname` works), `include`, `exclude` (array or `{ patterns: [] }`),
`projects` (config paths or inline objects) and `coverage.reportsDirectory`.

```typescript title="rstest.config.ts"
export default {
  root: __dirname,
  include: ['src/**/*.test.ts'],
  exclude: { patterns: ['**/fixtures/**'] },
  projects: ['./packages/app/rstest.config.ts'],
};
```

- **Run:** `<rstest> [--config <config>] <file> [-t '<name>'] [runOptions]`; the Test Explorer adds
  `--reporter=junit`.
- **Coverage:** adds `--coverage` and reads `coverage-final.json` from `reportsDirectory` or `coverage/`.

## Bun

**Detected by** an import of `bun:test`, a `bun` dependency in `package.json`, or a `bun.lock` / `bun.lockb` in
the workspace root. Tests run from the
folder of the nearest lockfile, else of the nearest `package.json`.

- **Run:** `bun test [-t '<name>'] [runOptions] <file>`. The Test Explorer adds
  `--reporter=junit --reporter-outfile=.bun-report.xml` and deletes the file afterwards.
- **Debug:** `bun test --inspect-wait [-t <name>]`, through the Bun extension.
- **Coverage:** `--coverage --coverage-reporter=lcov`, read from `coverage/lcov.info`.

## Deno

**Detected by** `Deno.test(` in the file, an import of `jsr:@std/expect`, `@std/assert`, `jsr:@std/assert` or
`https://deno.land/`, a `deno` dependency in `package.json`, or a `deno.json` / `deno.jsonc` in the workspace
root. `describe` / `it` from
`@std/testing/bdd` work as well.

**Read from the config:** `test.include` and `test.exclude`; comments are allowed. Tests run from the folder of
the nearest `deno.json`, so relative imports and the import map resolve.

- **Run:** `deno test --allow-all [--filter '<name>'] --junit-path=.deno-report.xml [runOptions] <file>`.
  `--allow-all` gives the test every Deno permission.
- **Debug:** `deno test --inspect-brk --allow-all`, attached on port 9229.
- **Coverage:** `--coverage=coverage`, then `deno coverage coverage --lcov > lcov.info`.

## Node.js test runner

**Detected by** an import or `require` of `node:test`. There is no config file: the default patterns, or
`jestrunner.defaultTestPatterns`, decide which files are tests.

- **Run:** `node --test [--test-name-pattern '<name>'] [runOptions] <file>`, or `jestrunner.nodeTestCommand`.
- **Debug:** `node --test [--test-name-pattern <name>] <file>`.
- **Coverage:** adds `--experimental-test-coverage` with an `lcov` reporter; a terminal run writes `lcov.info`.

> [!NOTE]
> On Node.js 20 and older a single test inside a `describe` block is not found; use Node.js 22 or newer. Whole
> files run in every version.

## Jest and Vitest side by side

If one folder has both configs, for example during a migration, their patterns decide:

| Jest `testMatch` matches | Vitest `include` matches | Result |
|---|---|---|
| yes | no | Jest |
| no | yes | Vitest |
| both or neither | | Jest, unless only one config has explicit patterns and the file misses them, then the other |

The same applies when `jestrunner.configPath` and `jestrunner.vitestConfigPath` are both set. In a monorepo each
package is detected on its own, without settings.

## Cypress

Jest Runner does not run Cypress. Files matching the `specPattern` of a `cypress.config.*` above them are left
out of the Jest and Vitest tests.
