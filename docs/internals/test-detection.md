---
description: >-
  How Jest Runner decides which framework a test file belongs to, and how it caches that and finds config files.
---

# Test Detection

Is this file a test, and of which framework? The answer decides whether CodeLens appears, whether the file is in
the Test Explorer, and which binary runs it from which directory. The code is in `src/testDetection/`, with
`ConfigResolver.ts` and `cache/CacheManager.ts`.

## The three checks

`testFileCache.isTestFile(filePath)` is the single entry point. It computes this and caches the result per file
(`{ framework, directory }` or `null`):

```mermaid
flowchart LR
  A[isTestFile] --> B{matchesTestFilePattern?}
  B -- no --> N[not a test file]
  B -- yes --> C{findTestFrameworkDirectory?}
  C -- none --> N
  C -- found --> D{hasConflictingTestFramework?}
  D -- Playwright testDir or Cypress specPattern --> N
  D -- no --> Y["{framework, directory}"]
```

1. **`matchesTestFilePattern`** (`testFileDetection.ts`): does the file match the test patterns that apply?
2. **`findTestFrameworkDirectory`** (`frameworkDetection.ts`): which framework owns it, from which directory?
3. **`hasConflictingTestFramework`** (`testFileDetection.ts`): is it claimed by Playwright or Cypress?

## Step 2 in detail: which framework

`findTestFrameworkDirectory(filePath)` stops at the first hit:

| Stage | Signal | Result directory |
|---|---|---|
| 1 | File content: `node:test` import | the file's directory |
| 2 | File content: `bun:test` import | the file's directory |
| 3 | File content: `Deno.test(`, `jsr:@std/expect`, `@std/assert`, `https://deno.land/` | the file's directory |
| 4 | File content: `@playwright/test` import (no result with `jestrunner.disablePlaywright`) | the file's directory |
| 5 | File content: `@rstest/core` or `rstest` import | nearest directory above with Rstest installed or configured, else the file's directory |
| 6 | Settings: `jestrunner.configPath` / `jestrunner.vitestConfigPath` resolve to an existing file | the workspace folder |
| 7 | Parent directories, from the file up to the workspace folder: `detectTestFramework(dir, file)` | that directory |
| 8 | Workspace folder: binaries, config files, dependencies, in the order Vitest, Jest, Bun, Deno, Playwright, Rstest | the workspace folder |

For a **folder** (**Run Tests on Path**) stages 1 to 5 are skipped, stage 7 starts at the folder, and test
patterns play no part: with both a Jest and a Vitest config, Jest wins.

`detectTestFramework(dir, file)` in stage 7 looks at one directory, in this order:

1. the imports of stages 1 to 5 (so a `bun:test` file in a Jest package is Bun),
2. a Jest and/or Vitest config: with both, `detectFrameworkByPatternMatch` decides, else Jest; then an Rstest
   config,
3. a `package.json` dependency (or a key such as `jest` or `rstest`) in `dependencies`, `devDependencies` or
   `peerDependencies`, in the order of `testFrameworks`,
4. an installed binary: `node_modules/.bin/<name>`, `node_modules/.bin/<name>.cmd` or
   `node_modules/<name>/package.json`.

A `vite.config.*` only counts as a Vitest config with a `test` section or `projects`, a `package.json` only
counts as a Jest config with a `jest` key (`configParsing.ts`).

### Jest and Vitest in the same directory

`detectFrameworkByPatternMatch(dir, file, jestConfig, vitestConfig)` in `patternMatching.ts`:

| Jest has explicit patterns | Vitest has explicit patterns | Decision |
|---|---|---|
| yes | yes | the one whose patterns match, `undefined` if both or neither (caller falls back to Jest) |
| yes | no | Jest if its patterns match, else Vitest |
| no | yes | Vitest if its patterns match, else Jest |
| no | no | `undefined` (caller falls back to Jest) |

## Step 1 in detail: which patterns

`getTestFilePatternsForFile` takes the first source that applies (custom config files count only if they exist):

1. `jestrunner.disableFrameworkConfig` → the default patterns, relative to the workspace folder.
2. `jestrunner.configPath` and `jestrunner.vitestConfigPath` both set → the tie-break above, else the union.
3. `jestrunner.configPath` → the Jest config's patterns.
4. `jestrunner.vitestConfigPath` → the Vitest config's patterns.
5. `jestrunner.playwrightConfigPath` → the Playwright config's patterns.
6. Otherwise, by directory (see below).
7. Nothing found → the default patterns, relative to the workspace folder.

For step 6 all patterns that may apply to a directory are collected once (`findDirectoryPatterns`): the nearest
framework above, those for files importing `node:test`, `bun:test`, Deno, Playwright or Rstest, and the
defaults. **A file matching none of them is no test, and its content is never read.** For the others the import
picks the set; without one it is the nearest framework above. Of a framework's config files, the first that
parses counts.

The defaults are `jestrunner.defaultTestPatterns`. A monorepo root config with `projects` (Jest, Vitest, Rstest)
contributes each project's patterns with its own `rootDir`.

### Matching a file

`fileMatchesPatternsExplicit()` makes the path relative to the config directory (or `rootDir`), then checks:

1. **Exclusions**: Jest `testPathIgnorePatterns` are regexes against the absolute path (`<rootDir>` removed);
   Vitest, Rstest, Deno `exclude` and Playwright `testIgnore` strings are globs against the relative path.
2. **Roots**: with Jest `roots`, the file must be below one of them.
3. **Patterns**: Jest `testRegex` against the absolute path; globs (`testMatch`, `include`, defaults) against the
   relative path, case-insensitively (`micromatch`).

## Step 3 in detail: conflicts

`hasConflictingTestFramework(file, framework)` looks for Playwright and Cypress configs in the parent
directories:

- **Playwright**: a file inside `testDir` (default `tests`, also when the config cannot be parsed) is not shown
  as a test of another framework. This keeps end-to-end `*.spec.ts` files out of the unit test runner.
- **Cypress**: a file matching `specPattern` of `cypress.config.*` is excluded, because Jest Runner does not run
  Cypress.

## Config path resolution for a run

`ConfigResolver.ts` picks the config file for the command line (`-c` for Jest, `--config` for Vitest and
Rstest):

```mermaid
flowchart TD
  A["resolveConfigPath(file, 'jestrunner.configPath')"] --> B["setting value: string or glob→path mapping<br/>(resolveConfigPathOrMapping, first matching glob)"]
  B --> C{useNearestConfig?}
  C -- yes --> D["findConfigPath: walk up from the file<br/>looking for the mapped name, else the framework's config names"]
  D -- found --> R[use it]
  C -- no --> E{setting gave a path?}
  D -- not found --> E
  E -- no --> Z["'' : pass no config,<br/>the framework resolves it itself"]
  E -- yes --> F["resolve against workspace folder + projectPath"]
  F -- exists --> R
  F -- missing --> G["findConfigPath fallback"]
  G -- found --> R
  G -- not found --> H["use the resolved path anyway<br/>(the framework reports the missing file)"]
```

With nothing configured **no** config is passed: the framework finds its own from the working directory, which is
right for monorepos. `getTestRunCwd` picks that directory:

1. `jestrunner.projectPath`,
2. for Jest, Vitest and Rstest the project directory detection found,
3. else the directory of the nearest `deno.json`, `bun.lock` or `playwright.config.*`,
4. else of the nearest `package.json`, else the workspace folder.

`findConfigPath` caches per directory and config names, so all files of a directory share one lookup.

## The caches

`CacheManager` (a singleton):

| Cache | Key | Value | Filled by |
|---|---|---|---|
| directory framework | directory + framework name | `boolean` (is the framework used there) | `isFrameworkUsedIn` |
| file framework | file path | `{ framework, directory }` or `null` | `testFileCache.isTestFile` |
| directory lookup | kind + directory | config file, framework and patterns (misses too) | `getConfigPath`, `getDirectoryFramework`, `findDirectoryPatterns` |
| imports | file path | frameworks whose test module the file imports | the content checks |
| parsed config | config path + content | parsed object | `parseConfigObject` |
| config path | `config:<dir>:<names>` | path or `undefined` | `findConfigPath` |

Invalidation is done by `DetectionWatcher`, from activation on, with or without the Test Explorer:

- everything: a `jestrunner.*` setting changes, or a framework config, custom config or `package.json` is
  created, changed or deleted (outside `node_modules`);
- one file: it is saved, created, changed or deleted, so a new `bun:test` import is picked up. Files never
  classified (build output) are ignored.

`extension.ts` then updates the `jestrunner.isTestFile` context and the CodeLens actions. A Test Explorer refresh
clears everything too. A change that touches no config or `package.json` (such as new `node_modules` in a project
that never names the framework) is seen after the next such change or a reload.

## Where detection is called from

| Caller | Function | Why |
|---|---|---|
| `extension.ts` | `testFileCache.isTestFile` | sets the `jestrunner.isTestFile` context for the editor menu |
| `TestRunnerCodeLensProvider` | `testFileCache.isTestFile` | only test files get CodeLens |
| `testDiscovery.findTestFiles` | `testFileCache.isTestFile` | filters the workspace scan |
| `TestFileWatcher` | `testFileCache.isTestFile` | adds created / opened / saved files |
| `ContinuousRuns` | `testFileCache.isTestFile` | tells test files from source files |
| `TestRunnerConfig.getTestCommand`, `buildTestArgs`, `getTestFramework` | `getTestFrameworkForFile` | picks the binary and the adapter |
| `TestRunnerConfig.getTestRunCwd`, `getPackagePath` | `findTestFrameworkDirectory` | working directory |
| `TestRunExecutor.createRunContexts` | `getTestFrameworkForFile` | groups files by framework |
| `DebugConfigurationProvider` | `config.getTestFramework` | picks the debug config builder |
| `parser.ts` | `isNodeTestFile` | picks the test file parser |
| `coverageProvider.shouldIgnoreFile` | `matchesTestFilePattern` | hides test files from the coverage view |
