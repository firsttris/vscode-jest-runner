<div align="center">

<img src="docs/Banner.png" alt="Test-Runner banner: Run or Debug Jest, Vitest, Node, Bun, Deno and Playwright" width="900">

<h1>Jest Runner runs the one test you are looking at.</h1>

<img src="docs/screenshots/codelens-dark.png" alt="VS Code with a Jest test file: Run and Debug above the describe block and each test, below the terminal after a click on Run with 6 passed tests" width="900">

**Run and debug Jest, Vitest, Playwright, Rstest, Bun, Deno and Node.js tests right from VS Code: one click above each test, zero configuration.**

Jest Runner adds **Run** and **Debug** above every `describe`, `it` and `test`, a native Test Explorer with coverage,
context menu entries and commands. It finds out per file which framework a test belongs to and starts your
project's own test runner with your config, in the terminal or the debugger.

[![VS Marketplace](https://vsmarketplacebadges.dev/version-short/firsttris.vscode-jest-runner.svg)](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner)
[![Installs](https://vsmarketplacebadges.dev/installs-short/firsttris.vscode-jest-runner.svg)](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner)
[![Rating](https://vsmarketplacebadges.dev/rating-short/firsttris.vscode-jest-runner.svg)](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner&ssr=false#review-details)
[![Open VSX](https://img.shields.io/open-vsx/v/firsttris/vscode-jest-runner?label=Open%20VSX)](https://open-vsx.org/extension/firsttris/vscode-jest-runner)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/firsttris/vscode-jest-runner/blob/master/LICENSE)
[![Docs](https://img.shields.io/badge/docs-firsttris.github.io%2Fvscode--jest--runner-99425b?logo=zensical&logoColor=white)](https://firsttris.github.io/vscode-jest-runner/)

[Why?](#why-jest-runner) •
[Features](#features) •
[Quick start](#quick-start) •
[FAQ](#faq) •
[Documentation](https://firsttris.github.io/vscode-jest-runner/) •
[Development](#development)

🖼️ **[Tour in pictures](https://firsttris.github.io/vscode-jest-runner/)**: CodeLens, Test Explorer, debugging and coverage, without installing anything

🤖 **Let an agent set it up**: give Claude Code or another coding agent your project and let it install the extension and write the settings, see [Quick start](#quick-start)

</div>

> **Config files are read, not executed.** Jest Runner finds your tests with a static parser for `jest.config.*`,
> `vitest.config.*` and the others: literals, local variables, `require()` of local files and wrappers such as
> `defineConfig` work; configs built at runtime (package imports, conditions, `process.env`) fall back to the
> default patterns. Then set `jestrunner.disableFrameworkConfig` and list your globs in
> `jestrunner.defaultTestPatterns`, see
> [A config the parser cannot read](https://firsttris.github.io/vscode-jest-runner/recipes.html#a-config-the-parser-cannot-read).

## Why Jest Runner?

**It runs exactly the test you ask for, the way your CI runs it.**

The extensions of Jest, Vitest and Playwright each cover one framework, and some keep a process running in the
background. Jest Runner does less on purpose: it runs the real CLI of your project when you click, in a terminal
or the debugger, with your config, your environment and your Node version. Nothing is emulated, so what passes
here passes in CI.

**For whom?** Anyone writing JavaScript or TypeScript tests in VS Code, VSCodium, Cursor or Windsurf: a single
package with Jest or Vitest, a monorepo with both side by side, end-to-end tests with Playwright, or Bun, Deno
and the Node.js test runner. Create React App, Nx, Next.js, NestJS, Vite and TanStack Start projects work out of
the box or with one setting.

- **One click per test**: Run and Debug above every `describe`, `it` and `test`, also for each row of `it.each`
- **Zero configuration**: the framework is detected per file from imports, config files, dependencies and binaries
- **Your own toolchain**: the `jest`, `vitest` or `playwright` installed in the project, started through your
  package manager when needed
- **Seven frameworks, one extension**: the same CodeLens, commands and Test Explorer for all of them, see
  [Supported test frameworks](#supported-test-frameworks)

## Features

Briefly per area; the details are on the linked page of the [documentation](https://firsttris.github.io/vscode-jest-runner/).

| Area | What Jest Runner does |
|---|---|
| ▶️ [CodeLens](https://firsttris.github.io/vscode-jest-runner/usage.html#codelens-actions) | **Run** and **Debug** above every `describe`, `it` and `test`; optional **Run --watch**, **Run --coverage** and coverage of the file under test only (`jestrunner.codeLens`) |
| 🐞 [Debugging](https://firsttris.github.io/vscode-jest-runner/internals/debugging.html) | Starts the VS Code debugger with only that test: breakpoints, variables, call stack, no launch configuration to write; extend it with `*DebugOptions` |
| 🧪 [Test Explorer](https://firsttris.github.io/vscode-jest-runner/usage.html#test-explorer) | Folders, files, `describe` blocks and tests in the Testing view with Run, Debug, Coverage and Update Snapshots profiles; failures at the failing line; updated on save and on config changes |
| 📊 [Coverage](https://firsttris.github.io/vscode-jest-runner/usage.html#coverage) | Covered and missed lines in the editor and the Test Coverage view, for Jest, Vitest, Rstest, Bun, Deno and Node.js |
| 🧭 [Commands and menus](https://firsttris.github.io/vscode-jest-runner/usage.html#context-menus-and-commands) | Run or debug the test at the cursor, a file, or a folder from the explorer; watch mode, update snapshots, run the previous test again; your own [keyboard shortcuts](https://firsttris.github.io/vscode-jest-runner/usage.html#keyboard-shortcuts) |
| 🔍 [Test detection](https://firsttris.github.io/vscode-jest-runner/internals/test-detection.html) | Per file from imports, config files, dependencies and binaries; reads `testMatch`, `testRegex`, `include`, `exclude`, `roots`, `testDir` and `projects` |
| 🔁 [Parameterized tests](https://firsttris.github.io/vscode-jest-runner/usage.html#parameterized-tests) | `it.each`, `test.each` and `describe.each` with one entry per row, `%s`, `%i`, `%#`, `$name` and `$obj.prop` filled in; dynamic names such as `it(MyClass.prototype.method.name, …)` |
| 📦 [Monorepos](https://firsttris.github.io/vscode-jest-runner/recipes.html#monorepo-with-jest-and-vitest-packages) | A config per package, Jest and Vitest side by side, glob-to-config mappings, the nearest config (`jestrunner.useNearestConfig`), a sub folder as project root |

Also: [custom commands](https://firsttris.github.io/vscode-jest-runner/recipes.html#create-react-app-and-other-wrappers)
such as `npm run test --` for Create React App, with `${workspaceFolder}` and `${env:NAME}`; extra CLI flags per
framework (`*RunOptions`); [ESM on Jest](https://firsttris.github.io/vscode-jest-runner/recipes.html#esm-projects-on-jest)
with one setting; [Node version managers](https://firsttris.github.io/vscode-jest-runner/recipes.html#node-version-managers-nvm-fnm-volta);
[Windows shells](https://firsttris.github.io/vscode-jest-runner/recipes.html#windows-powershell-cmdexe-and-git-bash)
(PowerShell, cmd.exe, Git Bash); and a **Jest Runner** output channel that logs what was detected and which command
was started. Every setting is in the [Settings Reference](https://firsttris.github.io/vscode-jest-runner/configuration.html).

### Supported test frameworks

| Framework | Run | Debug | Coverage | How it is detected |
|---|:-:|:-:|:-:|---|
| [Jest](https://jestjs.io/) | ✅ | ✅ | ✅ | `jest.config.*`, `jest` key in `package.json`, dependency or binary |
| [Vitest](https://vitest.dev/) | ✅ | ✅ | ✅ | `vitest.config.*` or `vite.config.*` with a `test` section, dependency or binary |
| [Playwright](https://playwright.dev/) | ✅ | ✅ | — | `import ... from '@playwright/test'`, `playwright.config.*` |
| [Rstest](https://rstest.rs/) | ✅ | ✅ | ✅ | `import ... from '@rstest/core'`, `rstest.config.*` |
| [Bun test](https://bun.sh/docs/cli/test) | ✅ | ✅ ¹ | ✅ | `import ... from 'bun:test'`, `bun.lock` |
| [Deno test](https://docs.deno.com/runtime/fundamentals/testing/) | ✅ | ✅ | ✅ | `Deno.test(...)`, `@std/assert` imports, `deno.json` |
| [Node.js test runner](https://nodejs.org/api/test.html) | ✅ | ✅ | ✅ | `import ... from 'node:test'` |

¹ Debugging Bun tests needs the [Bun for Visual Studio Code](https://marketplace.visualstudio.com/items?itemName=Oven.bun-vscode) extension.
What is read from each config file: [Supported Test Frameworks](https://firsttris.github.io/vscode-jest-runner/frameworks.html).

## Screenshots

<table>
  <tr>
    <td width="50%"><a href="https://firsttris.github.io/vscode-jest-runner/usage.html#test-explorer"><img src="docs/screenshots/explorer-dark.png" alt="VS Code Testing view: the tree of src, cart.test.js and the Cart block with six passed tests, three of them rows of it.each, next to the test file with green checks in the gutter"></a><br><sub><b>Test Explorer</b>: every test in one tree, each row of <code>it.each</code> on its own</sub></td>
    <td width="50%"><a href="https://firsttris.github.io/vscode-jest-runner/internals/debugging.html"><img src="docs/screenshots/debug-dark.png" alt="VS Code paused at a breakpoint in a Jest test: the line expect(total).toBe(34) highlighted, the variable total = 34 in the Variables view and the call stack on the left"></a><br><sub><b>Debug</b>: stopped at the breakpoint, <code>total = 34</code></sub></td>
  </tr>
  <tr>
    <td colspan="2"><a href="https://firsttris.github.io/vscode-jest-runner/usage.html#coverage"><img src="docs/screenshots/coverage-dark.png" alt="VS Code after a coverage run: cart.js with covered lines marked green and one missed line marked red, the Test Coverage view with 90.48 % for cart.js"></a><br><sub><b>Coverage</b>: the one line no test reaches, 90.48 % for <code>cart.js</code></sub></td>
  </tr>
</table>

## Jest Runner and the alternatives

Each framework has an extension of its own. Jest Runner is one extension for all of them, and one that does
nothing until you click.

| | What it is | Where Jest Runner differs |
|---|---|---|
| [Jest](https://marketplace.visualstudio.com/items?itemName=Orta.vscode-jest) (vscode-jest) | Jest in the background, runs tests on change, Test Explorer | Runs only the test you click, and Vitest, Playwright, Rstest, Bun, Deno and Node.js with the same CodeLens |
| [Vitest](https://marketplace.visualstudio.com/items?itemName=vitest.explorer) | The official Test Explorer integration for Vitest | Also Jest and the others, Jest and Vitest side by side in one monorepo, CodeLens and terminal runs |
| [Playwright Test for VS Code](https://marketplace.visualstudio.com/items?itemName=ms-playwright.playwright) | Playwright's own extension: runs, debugs and records tests, picks locators | Runs Playwright files next to your unit tests with the same actions; for recording and locators use Playwright's |
| VS Code's Testing view | The built-in place for tests, filled by extensions | Jest Runner is one of those extensions and fills it for seven frameworks |

## Quick start

Jest Runner runs in VS Code 1.100 or newer and in the editors based on it. Most projects need no configuration.

Pick the way that suits your editor:

- **Extensions view:** search for **Jest Runner** (`Ctrl+Shift+X` / `Cmd+Shift+X`) and click **Install**, or open
  it in the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner).
- **Command line:** `code --install-extension firsttris.vscode-jest-runner`
- **VSCodium, Cursor, Windsurf, Gitpod:** from [Open VSX](https://open-vsx.org/extension/firsttris/vscode-jest-runner),
  where every release is published too.
- **From a file:** the `.vsix` of each [release on GitHub](https://github.com/firsttris/vscode-jest-runner/releases/latest),
  then **Extensions: Install from VSIX…**
- **From an agent:** give Claude Code or another coding agent your project and say: "Install the VS Code extension
  firsttris.vscode-jest-runner and set it up for this project, following the
  [Getting Started guide](https://firsttris.github.io/vscode-jest-runner/getting-started.html) and the
  [Recipes](https://firsttris.github.io/vscode-jest-runner/recipes.html)."

Then open a test file: **Run** and **Debug** appear above each `describe`, `it` and `test`. Click **Run** to start
that test in the integrated terminal, or **Debug** to stop at your breakpoints. For the tree in the Testing view,
add this to your settings:

```json
"jestrunner.enableTestExplorer": true
```

Everything else is optional: commands per framework, run and debug options, config paths and test patterns are
in the [Settings Reference](https://firsttris.github.io/vscode-jest-runner/configuration.html), ready-made setups
for Create React App, nvm, ESM, monorepos and Windows shells in the [Recipes](https://firsttris.github.io/vscode-jest-runner/recipes.html).

> **Important:** Jest Runner does not bring a test framework of its own. It runs the `jest`, `vitest`,
> `playwright`, `rstest`, `bun`, `deno` or `node` of your project, so install the framework in the project
> (`npm install --save-dev jest`, for example). Inline coverage for Vitest also needs `@vitest/coverage-v8` or
> `@vitest/coverage-istanbul` and `coverage.provider` in its config, see
> [Coverage](https://firsttris.github.io/vscode-jest-runner/usage.html#coverage).

## FAQ

<details>
<summary><b>Does Jest Runner replace the official Jest, Vitest or Playwright extension?</b></summary>
<br>

It can. Jest Runner is deliberately small: it does not keep a test process running in the background or run tests
on save. It runs exactly the test you ask for, through the real CLI, and shows the result in the terminal or the
Test Explorer. If you only want a fast way to run and debug a single test, this is it.
</details>

<details>
<summary><b>How does it know whether a file is a Jest or a Vitest test?</b></summary>
<br>

Per file. Jest Runner first looks at the imports (`bun:test`, `node:test`, `@playwright/test`, `@rstest/core`,
`Deno.test`), then walks up the directories looking for `jest.config.*`, `vitest.config.*` or `vite.config.*`, then
checks `package.json` dependencies and installed binaries. When both Jest and Vitest configs exist, the `testMatch`
and `include` patterns decide. Details are in [Test Detection](https://firsttris.github.io/vscode-jest-runner/internals/test-detection.html).
</details>

<details>
<summary><b>My tests do not show up or the wrong framework is used.</b></summary>
<br>

Enable `jestrunner.enableDebugLogs` and open the **Jest Runner** output channel: it logs which config was read and
which patterns were applied. Config files are read by a static parser that does not execute code, so a config built
at runtime may not be understood. In that case set `jestrunner.disableFrameworkConfig: true` and list your test globs
in `jestrunner.defaultTestPatterns`. More in [Troubleshooting](https://firsttris.github.io/vscode-jest-runner/troubleshooting.html).
</details>

<details>
<summary><b>How do I use Create React App, a custom script or another config?</b></summary>
<br>

Replace the command, for example `"jestrunner.jestCommand": "npm run test --"` for Create React App; the same
exists as `vitestCommand`, `playwrightCommand`, `rstestCommand` and `nodeTestCommand`, with `${workspaceFolder}` and
`${env:NAME}`. Extra flags go into `jestrunner.runOptions` (and `vitestRunOptions` and so on), a config path or a
glob-to-config mapping into `jestrunner.configPath` and `jestrunner.vitestConfigPath`, a sub folder as project root
into `jestrunner.projectPath`. See the [Settings Reference](https://firsttris.github.io/vscode-jest-runner/configuration.html).
</details>

<details>
<summary><b>Can I run tests from the keyboard?</b></summary>
<br>

Yes. Jest Runner ships no default keybindings so it never collides with yours; add what you need in
**Preferences: Open Keyboard Shortcuts (JSON)**:

```json
{ "key": "alt+1", "command": "extension.runJest" },
{ "key": "alt+2", "command": "extension.debugJest" },
{ "key": "alt+3", "command": "extension.watchJest" },
{ "key": "alt+4", "command": "extension.runPrevJest" }
```

All commands keep their historic `Jest` names, but each one runs the framework of the current file. The full list
is under [Context menus and commands](https://firsttris.github.io/vscode-jest-runner/usage.html#context-menus-and-commands).
</details>

<details>
<summary><b>Does it work on Windows, with PowerShell, cmd and Git Bash?</b></summary>
<br>

Yes. Test names are quoted for the shell of your integrated terminal, `.cmd` shims such as `npx` are started
through `cmd.exe` where needed, long command lines are split and the whole process tree is killed on cancel. The
end-to-end tests run on Windows, macOS and Linux in CI.
</details>

<details>
<summary><b>Does it support ESM projects?</b></summary>
<br>

Vitest, Bun, Deno and the Node.js runner are ESM-native. For Jest set `jestrunner.enableESM: true`, which adds
`--experimental-vm-modules` to `NODE_OPTIONS` for runs and debug sessions.
</details>

<details>
<summary><b>Why does the editor show no coverage?</b></summary>
<br>

Coverage in the editor comes from the **Coverage** profile of the Test Explorer, so turn on
`jestrunner.enableTestExplorer`. Jest, Rstest, Node.js, Bun and Deno need nothing else; Vitest needs a coverage
provider (see above). The report directory is read from `coverageDirectory` or `reportsDirectory`, otherwise
`coverage/`. Playwright has no coverage.
</details>

## Documentation

Everything in detail, with search: **https://firsttris.github.io/vscode-jest-runner/**. To get going
[Getting Started](https://firsttris.github.io/vscode-jest-runner/getting-started.html) and
[Running & Debugging Tests](https://firsttris.github.io/vscode-jest-runner/usage.html), for your setup the
[Settings Reference](https://firsttris.github.io/vscode-jest-runner/configuration.html) with every `jestrunner.*`
setting, the [Recipes](https://firsttris.github.io/vscode-jest-runner/recipes.html) and
[Troubleshooting & FAQ](https://firsttris.github.io/vscode-jest-runner/troubleshooting.html), and for how it works
inside the [Architecture](https://firsttris.github.io/vscode-jest-runner/architecture.html) with the
[Module Reference](https://firsttris.github.io/vscode-jest-runner/internals/module-reference.html).

## Development

[![Build](https://img.shields.io/github/actions/workflow/status/firsttris/vscode-jest-runner/ci.yml?branch=master&label=build&logo=github)](https://github.com/firsttris/vscode-jest-runner/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/codecov/c/github/firsttris/vscode-jest-runner?logo=codecov)](https://codecov.io/gh/firsttris/vscode-jest-runner)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![VS Code API](https://img.shields.io/badge/VS%20Code%20API-1.100-007acc)](https://code.visualstudio.com/api)
[![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![Biome](https://img.shields.io/badge/Biome-60a5fa?logo=biome&logoColor=white)](https://biomejs.dev)

Requires Node.js 26 (the version CI uses), npm and VS Code 1.100 or newer.

```bash
git clone https://github.com/firsttris/vscode-jest-runner.git && cd vscode-jest-runner
npm ci
npm test        # unit tests
npm run build   # bundle to dist/extension.js, then press F5 in VS Code
```

`npm run test:e2e` starts real Jest and Vitest processes; `npm run lint` and `npm run typecheck` are what CI checks
besides. Debugging the extension, CI and the release are under
[Development & Release](https://firsttris.github.io/vscode-jest-runner/development.html), the big picture under
[Architecture](https://firsttris.github.io/vscode-jest-runner/architecture.html).

| Folder | Content |
|---|---|
| `src/testDetection` | Which framework a file belongs to: framework definitions, config parsers, test file patterns |
| `src/parsers` | The Babel parser for test files (`describe`, `it`, `it.each`, Playwright and Deno forms) and the parsers for JSON, JUnit, TAP and LCOV output |
| `src/testController` | The Test Explorer: run and coverage handlers, the debug profile, file and config watchers |
| `src/execution` | Arguments per framework for Test Explorer runs, spawning the process, cancellation, process tree kill |
| `src/reporters`, `src/reporting` | Reporters injected into Jest, Vitest and Node.js runs and the framing of their results |
| `src/debug` | The debug configuration for each framework |
| `src/test`, `src/e2e` | Unit tests with a VS Code mock, end-to-end runs of real Jest and Vitest processes |
| `docs` | The documentation, built with Zensical |

## Contributing

Bug reports, feature requests and pull requests are welcome. Start with the
[open issues](https://github.com/firsttris/vscode-jest-runner/issues); a good bug report names the framework and
its version and includes the **Jest Runner** output channel with `jestrunner.enableDebugLogs` turned on. Please run
`npm run lint && npm run typecheck && npm test` before opening a pull request; adding a framework is described under
[Development & Release](https://firsttris.github.io/vscode-jest-runner/development.html#adding-a-framework).

---

<div align="center">

⭐ **Like Jest Runner?** A [star on GitHub](https://github.com/firsttris/vscode-jest-runner) helps others find it, and so does a
[rating on the Marketplace](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner&ssr=false#review-details).

[Report a bug](https://github.com/firsttris/vscode-jest-runner/issues/new?template=bug_report.md) &nbsp;·&nbsp; [Request a feature](https://github.com/firsttris/vscode-jest-runner/issues/new?template=feature_request.md) &nbsp;·&nbsp; [Ask a question](https://github.com/firsttris/vscode-jest-runner/issues/new?template=question.md) &nbsp;·&nbsp; [Documentation](https://firsttris.github.io/vscode-jest-runner/)

<sub>License: <a href="https://github.com/firsttris/vscode-jest-runner/blob/master/LICENSE">MIT</a> · © Tristan Teufel and contributors<br>
Jest, Vitest, Playwright, Rstest, Bun, Deno and Node.js are trademarks of their respective owners. This project is not affiliated with them.</sub>

</div>
