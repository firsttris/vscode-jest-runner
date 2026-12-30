---
description: >-
  Every source file of the Jest Runner extension, what it does and which other files use it.
---

# Module Reference

Every source file under `src/` (tests excluded), what it exports and its main consumers (*Used by*). Paths are
relative to `src/`.

## Entry point and orchestration

| File | Responsibility | Key exports | Used by |
|---|---|---|---|
| `extension.ts` | Activation, `extension.*` commands, `jestrunner.isTestFile` context key, creates `JestTestController` when `enableTestExplorer` is on | `activate`, `deactivate` | VS Code |
| `testRunner.ts` | Terminal path: run / debug test, file or path, repeat the previous run | `TestRunner` | `extension.ts` |
| `testRunnerConfig.ts` | Facade over settings and detection: command, cwd, config path, arguments, debug config, variables | `TestRunnerConfig` | `extension.ts`, `TestController.ts`, `TestRunExecutor`, `DebugHandler`, `TestArgumentBuilder`, `DebugConfigurationProvider` |
| `frameworks.ts` | Per framework: command, config path, run / debug options, argument builder, supported actions | `getFramework`, `supportsAction`, `translateActionOptions` | `testRunnerConfig.ts`, `testRunner.ts`, `TestArgumentBuilder.ts`, `TestRunExecutor`, `DebugConfigurationProvider.ts`, `TestRunnerCodeLensProvider.ts` |
| `frameworkAdapters.ts` | Argument builders for one file and test name; name filters | `buildJestArgs`, `buildVitestArgs`, ..., `buildTestNameFilter` | `frameworks.ts`, `TestArgumentBuilder` |
| `TerminalManager.ts` | Reused terminals per framework, cwd and env; spares running watches | `TerminalManager` | `testRunner.ts` |
| `TestRunnerCodeLensProvider.ts` | CodeLens per test node and option, `each` menus, caches the last good result | `TestRunnerCodeLensProvider` | `extension.ts` |
| `util.ts` | CodeLens option validation | `validateCodeLensOptions`, `CodeLensOption` | `config/Settings.ts`, `testRunnerConfig.ts`, `TestRunnerCodeLensProvider.ts` |

## Test Explorer

| File | Responsibility | Key exports | Used by |
|---|---|---|---|
| `TestController.ts` | `vscode.TestController`, four run profiles, file watcher, serialized discovery | `JestTestController` | `extension.ts` |
| `testDiscovery.ts` | Workspace scan; folder, file and test items | `findTestFiles`, `getOrCreateFileTestItem`, `getOrCreateFolderTestItem`, `findFileTestItem`, `findFolderTestItem`, `parseTestsInFile`, `parseUnparsedFiles`, `processTestNodes` | `testTree.ts`, `TestController.ts`, `ContinuousRuns` |
| `testTree.ts` | Tree grouped by folder or suite | `discoverTests`, `getTestTree`, `clearTestTree`, `getSuiteItemsOfFile` | `TestController.ts`, `TestFileWatcher`, `TestCollector.ts` |
| `testController/TestRunExecutor.ts` | Run and Coverage handlers: run contexts, Windows command length, JUnit files, Deno coverage | `TestRunExecutor` | `TestController.ts` |
| `testController/ContinuousRuns.ts` | Reruns tests on save, one run at a time | `ContinuousRuns` | `TestController.ts` |
| `testController/DebugHandler.ts` | Debug profile: debugs the requested tests of the first file | `DebugHandler` | `TestController.ts` |
| `testController/TestFileWatcher.ts` | Syncs items with file events; mtime-based re-parse | `TestFileWatcher` | `TestController.ts` |
| `testController/TestConfigWatcher.ts` | Change event for settings, framework and custom configs | `TestConfigWatcher` | `DetectionWatcher` |
| `execution/TestCollector.ts` | Request → leaves per file; partial selection check | `collectTestsByFile`, `isPartiallySelected` | `TestRunExecutor`, `TestArgumentBuilder`, `DebugHandler`, `ContinuousRuns` |
| `execution/TestArgumentBuilder.ts` | Batched arguments per framework with reporters and coverage flags | `buildTestArgs` | `TestRunExecutor` |
| `execution/TestProcessRunner.ts` | Spawn (cmd.exe for `.cmd` shims), incremental parsing, buffer limit, cancel, tree kill | `executeTestCommand`, `runsInWindowsShell`, `logTestExecution` | `TestRunExecutor` |
| `testResultProcessor.ts` | Applies results to the `TestRun`: parser choice, file scoping, template aggregation, text fallback | `processTestResults`, `processTestResultsFromParsed` | `TestRunExecutor`, `TestProcessRunner` |
| `testResultTypes.ts` | The `JestResults` shape | `JestResults`, `JestFileResult`, `JestAssertionResult` | all parsers and processors |
| `matchers/TestMatcher.ts` | Result ↔ item matching: exact, templated, retry suffix, ancestors, short name, line | `findPotentialMatchesIn`, `findBestMatch`, `hasTemplateVariable` | `testResultProcessor.ts` |
| `coverageProvider.ts` | Finds coverage reports, reads JSON and LCOV, converts to `vscode.FileCoverage` | `CoverageProvider`, `DetailedFileCoverage` | `TestController.ts`, `TestRunExecutor` |

## Test detection

| File | Responsibility | Key exports | Used by |
|---|---|---|---|
| `testDetection/frameworkDefinitions.ts` | Framework names, config files, binaries, default patterns, shared types | `testFrameworks`, `allTestFrameworks`, `DEFAULT_TEST_PATTERNS`, `TestFrameworkName`, `TestPatterns`, `TestPatternResult`, ... | everything in detection, `TestConfigWatcher`, `coverageProvider`, `ConfigResolver` |
| `testDetection/frameworkDetection.ts` | Which framework owns a file, from which directory | `findTestFrameworkDirectory`, `detectTestFramework`, `isFrameworkUsedIn`, `isNodeTestFile`, `isBunTestFile`, `isDenoTestFile`, `isPlaywrightTestFile`, `isRstestTestFile`, `getParentDirectories` | `testFileDetection.ts`, `testFileCache.ts`, `testRunnerConfig.ts`, `parser.ts` |
| `testDetection/testFileDetection.ts` | Which patterns apply, pattern match, conflict check | `matchesTestFilePattern`, `getTestFrameworkForFile`, `hasConflictingTestFramework` | `testFileCache.ts`, `testRunnerConfig.ts`, `TestRunExecutor`, `coverageProvider.ts`, `TestRunnerCodeLensProvider.ts` |
| `testDetection/testFileCache.ts` | Cached "is test file, of which framework" | `testFileCache` | `extension.ts`, `TestRunnerCodeLensProvider.ts`, `testDiscovery.ts`, `TestFileWatcher`, `TestController.ts`, `ContinuousRuns`, `DetectionWatcher` |
| `testDetection/DetectionWatcher.ts` | Always-on cache invalidation; watchers shared with the Test Explorer | `DetectionWatcher` | `extension.ts`, `TestController.ts` |
| `testDetection/configParsing.ts` | Config and binary lookup, custom configs, default patterns | `getConfigPath`, `binaryExists`, `resolveAndValidateCustomConfig`, `packageJsonHasJestConfig`, `getDefaultTestPatterns` | `frameworkDetection.ts`, `testFileDetection.ts`, `ConfigResolver.ts` |
| `testDetection/patternMatching.ts` | Glob / regex matching with roots and excludes; Jest-vs-Vitest tie break | `fileMatchesPatternsExplicit`, `detectFrameworkByPatternMatch` | `testFileDetection.ts`, `frameworkDetection.ts` |
| `testDetection/configParsers/parseUtils.ts` | Static config evaluator | `parseConfigObject`, `readConfigFile` | all config parsers |
| `testDetection/configParsers/jestParser.ts` | Jest patterns and coverage directory | `getTestMatchFromJestConfig`, `parseCoverageDirectory` | `testFileDetection.ts`, `patternMatching.ts`, `coverageProvider.ts` |
| `testDetection/configParsers/vitestParser.ts` | Vitest patterns; is a `vite.config` a Vitest config | `getVitestConfig`, `viteConfigHasTestAttribute` | `testFileDetection.ts`, `patternMatching.ts`, `configParsing.ts` |
| `testDetection/configParsers/playwrightParser.ts` | `testDir`, `testMatch`, `testIgnore` | `getPlaywrightConfig`, `getPlaywrightTestDir` | `testFileDetection.ts` |
| `testDetection/configParsers/rstestParser.ts` | `root`, `include`, `exclude`, `projects` | `getRstestConfig` | `testFileDetection.ts` |
| `testDetection/configParsers/denoParser.ts` | `test.include` / `test.exclude` from `deno.json(c)` | `getDenoConfig` | `testFileDetection.ts` |
| `testDetection/configParsers/cypressParser.ts` | `specPattern`, to exclude Cypress specs | `getCypressSpecPattern` | `testFileDetection.ts` |
| `ConfigResolver.ts` | `jestrunner.configPath` / `vitestConfigPath`: glob mappings, nearest config | `resolveConfigPath`, `findConfigPath` | `testRunnerConfig.ts` |
| `cache/CacheManager.ts` | All detection caches and their invalidation | `cacheManager`, `CacheManager` | detection, `ConfigResolver.ts`, `TestController.ts` |
| `config/Settings.ts` | Typed `jestrunner.*` getters, per file or folder | `getJestCommand`, `getVitestRunOptions`, ... | `frameworks.ts`, `testRunnerConfig.ts`, `DebugConfigurationProvider.ts`, `TestConfigWatcher`, `configParsing.ts`, `testDiscovery.ts`, `testTree.ts`, `frameworkDetection.ts`, `testFileDetection.ts` |

## Parsing test files and runner output

| File | Responsibility | Key exports | Used by |
|---|---|---|---|
| `parser.ts` | Chooses the test file parser | `parseTestFile`, `parse` | `testRunner.ts`, `testDiscovery.ts`, `TestRunnerCodeLensProvider.ts` |
| `parsers/jestParser/index.ts` | API of the Babel parser | `parse` (default), node classes | `parser.ts` |
| `parsers/jestParser/babelParser.ts` | The walker: blocks, scope bindings, names, `each` expansion | `parse` | `index.ts` |
| `parsers/jestParser/helper.ts` | Babel plugins per extension, callee names | `parseOptions`, `getNameForNode`, `getCallExpression`, `shallowAttr`, `jsPlugins`, `tsPlugins`, `tsxPlugins` | `babelParser.ts` |
| `parsers/jestParser/parserNodes.ts` | Node classes: `ParsedNode`, `NamedBlock`, `ItBlock`, `DescribeBlock`, `Expect`, `ParseResult`, `ParsedRange` | the classes | `babelParser.ts`, consumers |
| `parsers/jestParser/types.ts` | `CodeLocation` | `CodeLocation` | parser nodes |
| `parsers/nodeTestParser.ts` | `node:test` parser (`@babel/traverse`) | `parseNodeTestFile`, `TestNode`, `ParseResult` | `parser.ts` |
| `parsers/OutputParser.ts` | Jest / Vitest `--json` output, also inside noisy output | `parseJestOutput`, `parseVitestOutput`, `convertVitestToJestResults` | `testResultProcessor.ts` |
| `parsers/junitParser.ts` | JUnit XML → `JestResults` (Rstest, Bun, Deno) | `parseJUnitXML` | `testResultProcessor.ts` |
| `parsers/tapParser.ts` | TAP → `JestResults`, with subtests and YAML diagnostics (Node.js fallback) | `parseTapOutput` | `testResultProcessor.ts` |
| `parsers/lcov-parser.ts` | LCOV → per-file lines, functions, branches | `parseLcov`, `LcovCoverageData` | `coverageProvider.ts` |
| `reporting/structuredOutput.ts` | The `@@JTR_START::` framing | `extractStructuredMessages`, `parseStructuredResults`, `buildMarker` | `runnerOutput.ts`, `testResultProcessor.ts` |
| `reporting/runnerOutput.ts` | Splits output into structured messages and Test Results text | `RunnerOutputStream`, `detectPrintedReports` | `TestProcessRunner.ts` |
| `reporters/reporterPaths.ts` | Writes the four reporters to the temp directory if outdated | `getReporterPaths` | `frameworkAdapters.ts`, `TestArgumentBuilder.ts`, `TestRunExecutor` |
| `reporters/jestReporterTemplate.js` | Jest reporter (bundled as string) | (file content, bundled as string) | `reporterPaths.ts` |
| `reporters/vitestReporterTemplate.js` | Vitest reporter (`onTestRunEnd` / `onFinished`) | | `reporterPaths.ts` |
| `reporters/nodeReporterTemplate.js` | `node:test` reporter generator | | `reporterPaths.ts` |
| `reporters/playwrightReporterTemplate.js` | Playwright reporter, combines the projects of a test | | `reporterPaths.ts` |

## Debugging

| File | Responsibility | Key exports | Used by |
|---|---|---|---|
| `debug/DebugConfigurationProvider.ts` | Launch configuration per framework: program, custom command, env, user overrides | `getDebugConfiguration` | `testRunnerConfig.ts` |

## Utilities

| File | Responsibility | Key exports |
|---|---|---|
| `utils/ArgUtils.ts` | Merge arguments without duplicate flags | `appendUniqueArgs`, `prependUniqueArgs` |
| `utils/AstUtils.ts` | Babel AST node → value | `astToValue` |
| `utils/Logger.ts` | **Jest Runner** output channel; `logDebug` needs `enableDebugLogs` | `logInfo`, `logWarning`, `logError`, `logDebug`, `getOutputChannel` |
| `utils/PathUtils.ts` | Path normalization, symlinks, regex escaping, glob mappings | `isWindows`, `normalizePath`, `normalizeDriveLetter`, `toRunnerPath`, `escapeRegExpForPath`, `resolveConfigPathOrMapping`, `getDirName`, `getFileName` |
| `utils/ResolverUtils.ts` | Package binaries, `pnpm exec` / `yarn` / `npx --no-install` by lockfile, config walk-up | `resolveBinaryPath`, `packageRunner`, `resolveConfigPath` |
| `utils/ShellUtils.ts` | ANSI stripping, command and env parsing, quoting per shell, `.cmd` shims | `stripAnsi`, `parseShellCommand`, `parseCommandAndEnv`, `normalizeArgsForNonShellSpawn`, `needsWindowsShell`, `quoteArgsForTerminal`, `toTerminalCommand`, `quoteForCmd` |
| `utils/TestNameUtils.ts` | Name patterns, placeholders, full name at a line, quoting | `escapeRegExp`, `resolveTestNameStringInterpolation`, `toTestNamePattern`, `toTestItemNamePattern`, `toTestItemsNamePattern`, `findFullTestName`, `updateTestNameIfUsingProperties`, `quote`, `unquote`, `escapeSingleQuotes`, `TestNode` |
| `utils/VariableUtils.ts` | `${workspaceFolder}`, `${workspaceRoot}`, `${workspaceFolderBasename}`, `${userHome}`, `${env:X}` | `resolveVariables` |

## Build artifacts

| File | Responsibility |
|---|---|
| `vite-env.d.ts` | Type declarations for the `?raw` imports of the reporter templates |

## Dependency direction

```mermaid
flowchart LR
  UI["extension · TestController · CodeLensProvider"] --> ORCH["TestRunner · TestRunExecutor · DebugHandler"]
  ORCH --> CFG["TestRunnerConfig · DebugConfigurationProvider · TestArgumentBuilder · frameworkAdapters"]
  CFG --> DET["testDetection/* · ConfigResolver · Settings"]
  ORCH --> EXEC["TerminalManager · TestProcessRunner"]
  EXEC --> RES["structuredOutput · testResultProcessor · TestMatcher · parsers/*"]
  ORCH --> COV["coverageProvider · lcov-parser"]
  UI --> PARSE["parser · jestParser · nodeTestParser"]
  DET --> CACHE["CacheManager"]
  CFG --> UTIL["utils/*"]
  DET --> UTIL
  RES --> UTIL
```

`vscode` is fully mocked in the unit tests.
