# Change Log

Every release with its pull requests is listed under
[Releases on GitHub](https://github.com/firsttris/vscode-jest-runner/releases). This file sums up what changed
for users; releases with only dependency, documentation or CI updates are left out.

## 0.5.0 - 2026-12-25

### Added

- Continuous run in the Test Explorer (the eye icon): watched tests run again on save, with every framework (#566)
- `jestrunner.testSearchDirectories` limits the Test Explorer to several directories, for monorepos (#505)
- `jestrunner.testExplorerGrouping`: show suites and tests without the folder and file levels (#511)
- Settings can differ per folder of a multi-root workspace (#566)
- The Test Results panel shows the runner's output live, and failed comparisons in Jest, Vitest and Node.js open as
  a diff (#565)

### Changed

- Values in folder settings that VS Code ignored so far now take effect (#566)
- Finding tests in large projects is several times faster, and test files are parsed only when needed. The filter of
  the Testing view therefore only finds tests of files that were expanded, run or opened before (#566)
- Commands have neutral titles, "Run Test" instead of "Run Jest". Their IDs and your keybindings stay the same (#561)
- Run Tests on Path appears in the explorer menu only for folders and for files with a usual test name (#561)
- One terminal per framework and working directory, so a run no longer closes a running watch (#561)
- Actions a framework does not support, such as watch or coverage with Playwright, show a message, and their CodeLens
  is left out (#564)
- Node.js 20 and older: a single test inside a `describe` is no longer found by the Test Explorer. Whole files still
  run (#565)

### Fixed

- Playwright results in the Test Explorer are correct for whole files and several browsers (#566)
- Node.js: only the selected tests run, no others with a similar name (#565), and skipped tests are no longer shown as
  passed (#566)
- Updating snapshots works with Node.js, Deno and Playwright (#564)
- Coverage of the current file works with Vitest, Rstest and Node.js (#564)
- `enableESM` keeps the `NODE_OPTIONS` that are already set (#564)
- Cancelling on Linux and macOS also ends runners started through `npx` or `npm test` (#565)
- Running a folder uses the framework of that folder (#564)
- Newly installed frameworks, changed configs and the CodeLens settings are picked up without reloading the window (#564)
- Run Tests on Path works from the Command Palette, and Run Previous Test without an open editor (#561)
- Windows: running a single Deno test from Git Bash (#566)
- Runs no longer lose their results when another VS Code window starts tests at the same moment (#566)
- `lcov.info` of Node.js and `.vitest/json/output.json` of Vitest 5 are no longer left in the project (#566)

## 0.4.152 - 2026-12-01

### Added

- `jest.config.cts` and `jest.config.mts` are detected (#547)

### Fixed

- Jest and Vitest are found in pnpm projects and on machines without npx (#544)
- Deno, Playwright and Rstest configs in a parent folder are used
- Jest `roots`, `testMatch` with `<rootDir>` and Playwright `testIgnore` globs are matched correctly
- `*RunOptions` also apply to Test Explorer runs of whole files, and repeated values are no longer lost
- Deno runs of a single test filter by its name again
- Names of `it.each` rows (`$#`, `$a.b`, `%p`, `%d`, `%%`) are filled in as Jest does
- `${workspaceFolder}` in debug options works in multi-root workspaces

## 0.4.151 - 2026-10-08

### Added

- [Documentation website](https://firsttris.github.io/vscode-jest-runner/)

### Fixed

- A test that never ran is no longer shown as passed in the Test Explorer
- `args` in the debug options are added to the generated ones instead of being dropped
- Debugging a file or `describe` block covers all of its tests, not only the first
- `enableESM` behaves the same in the terminal and the Test Explorer

### Changed

- Faster test detection: test files and configs are read once and cached
- The terminal is named after the framework it runs

## 0.4.150 - 2026-10-05

### Added

- VS Code variables such as `${workspaceFolder}` and `${env:NAME}` in the command settings (#514)

## 0.4.149 - 2026-09-28

### Added

- Run or debug a single row of `it.each` and `describe.each` from a menu (#510)
- Coverage is shown for failing Vitest runs too

### Fixed

- Name filters match the test names of Vitest 5 (#512)
- Windows: quoting per terminal shell, and long command lines are split
- Test Explorer runs in monorepos use the right working directory per framework

## 0.4.147 - 2026-04-17

- `jestrunner.projectPath` limits test discovery to that folder (#505)

## 0.4.138 to 0.4.143 - 2026-03-20 to 2026-04-01

- Test names are matched exactly, including `describe` blocks and all their parents
- Arguments are no longer passed twice (#485, #490)
- Watch mode works with Vitest (#487)
- Paths with special characters run from the Test Explorer (#498)

## 0.4.135 - 2026-03-05

- Rstest support (#478)

## 0.4.129 - 2026-02-10

- Playwright support (#465); `jestrunner.disablePlaywright` turns it off since 0.4.130

## 0.4.127 - 2026-02-09

- The Test Explorer shows tests in their folders (#464)

## 0.4.123 to 0.4.126 - 2026-02-05 to 2026-02-09

- Dynamic test names from variables, template literals and properties are resolved
- `projects` in Jest and Vitest configs are supported

## 0.4.121 - 2026-02-03

- Node.js test runner, Bun and Deno support (#456)

## 0.4.105 to 0.4.111 - 2026-01-26 to 2026-01-27

- ESM support for Jest is opt-in through `jestrunner.enableESM` (#441)
- New settings `jestrunner.defaultTestPatterns` and `jestrunner.disableFrameworkConfig`
- The editor context menu only appears in test files

## 0.4.98 to 0.4.102 - 2026-01-22 to 2026-01-25

- Jest and Vitest side by side in a monorepo (#434)
- `rootDir` and the `jest` key in `package.json` are respected (#430)
- New setting `jestrunner.enableDebugLogs`

## 0.4.86 - 2026-01-15

### Added

- Full Vitest support with automatic framework detection
- Separate Vitest configuration options: `vitestCommand`, `vitestConfigPath`, `vitestRunOptions`, and `vitestDebugOptions`
- Automatic detection between Jest and Vitest based on config files, package.json, and binaries
- Support for mixed Jest/Vitest monorepos with per-package framework detection
- Vitest config file detection including both `vitest.config.*` and `vite.config.*` files
- Updated extension name to "Jest / Vitest Runner" to reflect dual framework support

## 0.4.80 2025-04-11

- Automatic Jest Detection and possibility to define Include & Exclude patterns
- New Vscode Test API & Test Explorer
- Use NPX to find jest Binary
- **Breaking Change:** Renamed `codeLensSelector` setting to `testFilePattern` for clarity
  - Backward compatibility maintained: old `codeLensSelector` setting still works
  - Migration: Update your settings from `jestrunner.codeLensSelector` to `jestrunner.testFilePattern`
  - The old setting is deprecated and will show a warning in VS Code settings

## 0.4.52 - 2022-08-14

- Let CI continously publish extension to ovsx 
- Refactor jestRunner.ts to inject config in constructor #263

## 0.4.48 - 2022-08-14

- Github Actions CI building the addon continously for changes on master #246
- support for external native terminal run #258

### Added

## 0.4.48 - 2022-03-09

### Added

- Respect "Change Directory To Workspace Root" setting when in Debug mode (#194) #224
- feat(codelens): add options to display desired codelens #213
- fix: missing import for CodeLensOption #232
- Add basic CI using GitHub Actions #236
- Adds yarnPnpCommand to config #231
- Update jest-editor-support, fix CI #239
- fix: valid jestBinPath is js file #244
- Update jest-editor-support and only import parser #240

## 0.4.47 - 2021-09-09

### Added

- add watch mode on codelens (#204)
- Support searching for Typescript configuration files in monorepo environments (#195)
- Add config option to preserve editor focus on test run (#205)

### Fixed

- Fix path for yarn 2 release file (#197)
- Fix explorer menus not showing (#184)

## 0.4.44 - 2021-06-12

### Fixed

- escape yarn version for pnp

## 0.4.43 - 2021-06-12

### Fixed

- rest debug arguments back to default

## 0.4.41 - 2021-06-12

### Fixed

- simplyfied yarn pnp implementation, removed jestrunner.detectYarnPnpJestBin config option

## 0.4.40 - 2021-06-12

### Fixed

- updated jest-editor-support to v29
- optimized escaping of filepath

## 0.4.39 - 2021-06-03

### Added

- extended readme.md with how to debug tsx/jsx

## 0.4.37 - 2021-06-03

### Fixed

- wrong escaping of filename

## 0.4.35 - 2021-06-02

### Added

- Add explorer menus to run and debug tests with jest #149
- chore: use eslint vs. tslint #178

### Fixed 

- escape special characters in test filepath (#114) #162
- Keep Run/Debug buttons shown when failed to parse document #163

## 0.4.34 - 2021-04-11

### Fixed

- auto detect project path with jest binary #156
- add option to command palette to update snapshots #152
- remove run jest file from context menu (still available in command palette strg + shift + p)
- add option changeDirectoryToWorkspaceRoot to enable/disable changing directory to workspace root before executing the test

## 0.4.33 - 2021-04-06

### Fixed

- resolve jest test name string interpolation for test pattern such as test.each #148
- Parameterised test support and deps cleanup #146
- Escape plus sign in file path #140

## 0.4.31 - 2020-10-26

### Fixed

- Escape single quotes on Testnames (Linux)

## 0.4.29 - 2020-10-26

### Remove

- Dynamic resolution of ProjectPath

## 0.4.28 - 2020-10-24

### Added

- Dynamic resolution of ProjectPath

## 0.4.27 - 2020-10-14

### Added

- Dynamic Jest config (jest.config.js) resolution (monorepo)

## 0.4.24 - 2020-09-16

### Added

- Yarn 2 Pnp Support
- Ability to define fixed ProjectPath instead of workspaceFolder (monorepo)

## 0.4.22 - 2020-06-05

### Added

- add new settings testFilePattern which enables CodeLens for files matching this pattern (default **/*.{test,spec}.{js,jsx,ts,tsx})

## 0.4.21 - 2020-06-02

### Added

 - debug Jest CodeLens option

## 0.4.20 - 2020-06-02

### Added

- change CodeLens filename pattern to *.test.ts,*.test.js,*.test.tsx,*.test.jsx
- add Settings to disable CodeLens

## 0.4.19 - 2020-05-28

### Added

- CodeLens option to start Tests

## 0.4.18 - 2020-05-22

### Added

- Added option to run jest file with coverage to the command palette

### Fixed
- Reduced bundle size
- Run test outside a describe block

## 0.4.17 - 2020-05-07

### Fixed

- powershell not working due to &&

## 0.4.16 - 2020-05-07

### Fixed

- run previous test is just cd-ing when last run was debug

## 0.4.12 - 2020-01-20

### Fixed

- remove ExactRegexMatch approach due to to many issues
- fix Commandline on Windows10

## 0.4.11 - 2019-12-20

### Fixed

- Ability to start Test by clicking anywhere inside the line-range

### Changed

- Changed build to Webpack bundle

## 0.4.9 - 2019-12-16

### Added

- integrated jest parser of jest-editor-support
- Warning about incorrect config

## 0.4.7 - 2019-12-14

### Fixed

- Fix dependency Issue

## 0.4.5 - 2019-12-13

### Changed

- Removed icon from context menu entry

## 0.4.4 - 2019-12-13

### Added

- Add ability to add CLI Options to run Jest command with jestrunner.runOptions

## 0.4.3 - 2019-12-13

### Fixed

- Support for Workspaces for Run and Debug Mode
- Overlapping Test Names
- Escape Special Characters

## 0.4.2 - 2019-10-19
 
### Changed 

- Extended Readme.

## 0.4.0 - 2019-10-19

### Added

- Context menu icon.

### Changed

- Deprecated `jestrunner.runOptions` option in favor of `jestrunner.debugOptions`.

### Fixed

- Debug Jest fails for CMD and GIT bash ([#38](https://github.com/firsttris/vscode-jest-runner/issues/38)).

## 0.0.1 - 2017-12-29

- Initial release

---

The file format is based on [Keep a Changelog](http://keepachangelog.com/).
