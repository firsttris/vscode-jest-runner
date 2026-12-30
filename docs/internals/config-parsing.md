---
description: >-
  How Jest Runner reads jest, vitest, playwright, rstest and deno config files statically, without running them.
---

# Config File Parsing

Jest Runner reads `jest.config.*`, `vitest.config.*` / `vite.config.*`, `playwright.config.*`, `rstest.config.*`,
`cypress.config.*` and `deno.json(c)` to find the tests and coverage reports, **without executing them**. The
file is parsed into a Babel AST, and an evaluator (`src/testDetection/configParsers/parseUtils.ts`,
`src/utils/AstUtils.ts`) turns the subset configs normally use into a plain object.

## Why not just `require()` the config

Executing a config needs a TypeScript loader, the project's dependencies, its Node version and `process.env`,
all inside VS Code, for every package of a monorepo. Static parsing is safe, fast and free of side effects, but
does not understand dynamic configs. For those there is `jestrunner.disableFrameworkConfig`.

## The generic evaluator

### `parseConfigObject(content, configPath?)`

Parses with `@babel/parser` (`typescript` and `jsx` plugins) and returns the exported object, or `undefined`:

1. **Collect bindings** (`collectBindings`): top-level `const`/`let`/`var` and `export const`, including
   destructuring (`const { a, b = 1 } = obj`). `__dirname` and `__filename` stay as these strings, which the
   framework parsers resolve.
2. **Resolve `require()`** (`resolveRequireValue`): `require('./relative')` becomes the `module.exports` of that
   file (`.js`, `.ts`, `.cjs`, `.mjs`, `index.*`), recursively, without cycles. Packages are not resolved.
3. **Find the export**: `export default`, `module.exports =` or `exports.default =`.
4. **Unwrap** (`resolveConfigNode`): parentheses, `as` casts and `!` are stripped, identifiers looked up. A
   wrapper call of any name (`defineConfig(x)`, `createJestConfig(x)`) yields its first argument that resolves,
   so of an exported `mergeConfig(a, b)` only `a` is read. A function, or an arrow argument
   (`defineConfig(() => ({...}))`), yields the object it returns.
5. **Evaluate** with `astToValue(node, bindings)`.

### `astToValue(node, bindings)`

| Node | Result |
|---|---|
| string, number, boolean, `null`, `undefined` | the value |
| identifier | the binding's value, `undefined` if unknown |
| array literal | evaluated elements, spreads included |
| object literal | evaluated properties; a resolvable `...spread` is merged |
| template literal | the string, if every `${expr}` resolves |
| `a + b` | concatenation of two strings |
| `obj.prop` | the property; `x.name` of an unknown `x` yields `'x'` (for `it(Foo.prototype.bar.name)`) |
| call expression inside a value | its object arguments merged, else `undefined` |
| anything else (conditions, `process.env`, `new`, regular expression literals) | `undefined` |

An `undefined` property is dropped, so a partly dynamic config still yields its static parts. The test file
parser uses the same evaluator (see [Test File Parsing](test-parsing.md)).

## The framework parsers

All are in `src/testDetection/configParsers/` and return `TestPatterns` objects (`patterns`, `isRegex`,
`rootDir`, `roots`, `ignorePatterns`, `excludePatterns`, `dir`), one per project.

### `jestParser.ts`

- `getTestMatchFromJestConfig(path)`: `.json` files and the `jest` key of `package.json` are read as JSON,
  others with `parseConfigObject`.
- Fields: `rootDir` (`__dirname` or relative to the config), `roots`, `testMatch` (globs, wins over
  `testRegex`), `testRegex` (string or array, sets `isRegex`), `testPathIgnorePatterns`. With only `roots` or
  ignore patterns, the default patterns are used.
- `projects`: inline objects, or literal paths to config files relative to the config. Globs, directories and
  `<rootDir>` in these strings are not resolved.
- `parseCoverageDirectory(path, framework)`: `coverageDirectory` for Jest, `coverage.reportsDirectory` (also
  under `test.`) for Vitest and Rstest, relative to `rootDir` / `root`.

### `vitestParser.ts`

- `getVitestConfig(path)`: `test.include`, `test.exclude`, `test.dir`, `root` and `test.projects` (objects or
  config file paths, recursive).
- `viteConfigHasTestAttribute(path)`: a `vite.config.*` is a Vitest config when it has `test` or `projects`. If
  it cannot be parsed, the text is searched for `test =`.

### `playwrightParser.ts`

- `getPlaywrightConfig(path)`: `testDir` (default `tests`), `testMatch` and `testIgnore` (strings or arrays).
  Regular expression literals cannot be read: for `testMatch` the default patterns apply.
- `getPlaywrightTestDir(path)`: the `testDir`, used by the conflict check.

### `rstestParser.ts`

`getRstestConfig(path)`: `root` (`__dirname` understood), `include`, `exclude` (array or `{ patterns: [...] }`)
and `projects` (paths or inline objects).

### `denoParser.ts`

`getDenoConfig(path)`: `test.include` and `test.exclude` of `deno.json(c)`; comments are stripped if plain JSON
parsing fails.

### `cypressParser.ts`

`getCypressSpecPattern(path)`: `specPattern` at the top level or under `e2e`, only used to **exclude** Cypress
specs.

### `configParsing.ts`

Lookup helpers for detection:

- `getConfigPath(dir, framework)`: the framework's first config file in `dir` (`vite.config.*` needs `test` or
  `projects`, `package.json` needs a `jest` key).
- `binaryExists(dir, name)`: `node_modules/.bin/<name>`, `<name>.cmd` or `node_modules/<name>/package.json`.
- `resolveAndValidateCustomConfig(settingKey, file)`: resolves `jestrunner.configPath`,
  `jestrunner.vitestConfigPath` or `jestrunner.playwrightConfigPath` (string or glob mapping) against the
  workspace folder, if the file exists.
- `getDefaultTestPatterns(path)`: `jestrunner.defaultTestPatterns` of that workspace folder, or the built-ins.

## Examples of what resolves

```typescript title="resolves fully"
import { defineConfig } from 'vitest/config';
const unitTests = ['src/**/*.test.ts'];
const base = { root: __dirname, test: { exclude: ['**/e2e/**'] } };
export default defineConfig({
  ...base,
  test: { ...base.test, include: [...unitTests, `tests/${'integration'}/**/*.ts`] },
});
```

```javascript title="resolves through require()"
// jest.config.js
const { testMatch } = require('./jest.base.js');   // module.exports = { testMatch: [...] }
module.exports = { rootDir: __dirname, testMatch, projects: ['./packages/api/jest.config.js'] };
```

```typescript title="resolves partially: patterns missing, defaults apply"
import { nxPreset } from '@nx/jest/preset';        // package import: ignored
export default {
  ...nxPreset,                                     // unknown spread: skipped
  testMatch: process.env.CI ? ciMatch : devMatch,  // conditional: undefined
  coverageDirectory: '../../coverage/apps/web',    // literal: kept
};
```

In the last case the default patterns find the tests, and coverage is still read from the right directory.

## Error handling

A parser that fails returns `undefined`, which counts as "no config": the next candidate is tried, then the
default patterns apply. A syntax error in a config never breaks detection.
