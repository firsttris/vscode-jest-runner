---
description: >-
  All pages of the Jest Runner docs: install and use the extension, settings, recipes, troubleshooting and how it works inside.
---

# Documentation

New here? Start with [Getting Started](getting-started.md). The short version is in the
[README on GitHub](https://github.com/firsttris/vscode-jest-runner#readme), all of this also
[as a website with search](https://firsttris.github.io/vscode-jest-runner/).

<img src="screenshots/codelens-dark.png" alt="Jest Runner in VS Code: Run and Debug above each test of a Jest file, and the terminal with 6 passed tests after a click on Run" width="900">

## User Guide

| | |
|---|---|
| [Getting Started](getting-started.md) | Install and run your first test |
| [Running & Debugging Tests](usage.md) | Test Explorer, commands, shortcuts, watch mode, snapshots, coverage |
| [Supported Test Frameworks](frameworks.md) | Jest, Vitest, Playwright, Rstest, Bun, Deno, Node.js |
| [Settings Reference](configuration.md) | Every `jestrunner.*` setting and its default |
| [Recipes](recipes.md) | Monorepos, several configs, Create React App, nvm, ESM, custom commands |
| [Troubleshooting & FAQ](troubleshooting.md) | Tests not found, wrong framework, no result, no breakpoint |

## Internals

| | |
|---|---|
| [Architecture](architecture.md) | The big picture |
| [Test Detection](internals/test-detection.md) | Which framework a file belongs to |
| [Config File Parsing](internals/config-parsing.md) | Reading `jest.config.*` and the others without running them |
| [Test File Parsing](internals/test-parsing.md) | From `describe` and `it` to the test tree |
| [Command Building & Execution](internals/execution.md) | Arguments, terminal and child processes, Windows |
| [Reporters & Result Matching](internals/results.md) | How results reach the Test Explorer |
| [Test Explorer](internals/test-explorer.md) | Discovery, watchers, run profiles |
| [Debugging](internals/debugging.md) | Debug configurations per framework |
| [Coverage](internals/coverage.md) | Istanbul JSON and LCOV |
| [Module Reference](internals/module-reference.md) | Every source file and who uses it |
| [Development & Release](development.md) | Build, test, CI, release, conventions |
