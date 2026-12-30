---
description: >-
  Install Jest Runner in VS Code, run and debug your first test from above its line and switch on the Test Explorer.
---

# Getting Started

Most projects need no configuration: install Jest Runner, open a test file, click **Run**.

## Install

You need VS Code 1.100 or newer. Pick one way:

- **Extensions view** (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd>, macOS <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd>):
  search for **Jest Runner** and click **Install**.
- **Command line:**

  ```bash
  code --install-extension firsttris.vscode-jest-runner
  ```

- **VSCodium, Cursor, Windsurf, Gitpod:** editors without the Visual Studio Marketplace install from
  [Open VSX](https://open-vsx.org/extension/firsttris/vscode-jest-runner), where every release is published too.

## Your first test run

1. Open a folder or multi-root workspace with tests for one of the [supported frameworks](frameworks.md).
   The framework must be installed in the project: Jest Runner runs its `jest`, `vitest`, `playwright`,
   `rstest`, `bun`, `deno` or `node`.
2. Open a test file. Every `describe`, `it` and `test` has **Run** and **Debug** above it.
3. Click **Run**: a terminal named `jest` (or `vitest`, ...) runs exactly that test.
4. Click **Debug**: a VS Code debug session runs it, with your breakpoints.

> [!TIP]
> The framework is chosen per file: by its imports, the nearest config file, `package.json` and the installed
> binaries. Details: [Test Detection](internals/test-detection.md).

## Enable the Test Explorer

The **Testing** view shows all tests of the workspace as a tree, with results, error messages at the failing
line and coverage. It is off by default:

```json title="settings.json"
"jestrunner.enableTestExplorer": true
```

It offers **Run**, **Debug**, **Coverage** and **Update Snapshots**; see
[Running & Debugging Tests](usage.md#test-explorer).

## Choose your entry points

| Entry point | Default | Setting |
|---|---|---|
| **Run** and **Debug** above tests | on | `jestrunner.enableCodeLens`, `jestrunner.codeLens` |
| Test Explorer | off | `jestrunner.enableTestExplorer` |
| Editor context menu **Run Test** / **Debug Test** | on, for test files | — |
| Explorer context menu **Run Tests on Path** / **Debug Tests on Path** | on, for folders and test files | — |
| Command Palette (`Run Test`, `Debug Test`, `Run Test in Watch Mode`, ...) | on | — |
| Keyboard shortcuts | none | `keybindings.json`, see [shortcuts](usage.md#keyboard-shortcuts) |

## Next steps

- [Running & Debugging Tests](usage.md): all actions, watch mode, snapshots, coverage
- [Settings Reference](configuration.md) and [Recipes](recipes.md): custom commands, CLI flags, several configs
- [Supported Test Frameworks](frameworks.md): what is read from `jest.config.js`, `vitest.config.ts` and others
- [Troubleshooting & FAQ](troubleshooting.md): tests do not show up or the wrong runner is used
