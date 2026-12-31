---
description: >-
  Every jestrunner.* setting of Jest Runner with its default: commands, config paths, run and debug options, Test Explorer.
---

# Settings Reference

Nothing is required. All settings start with `jestrunner.` and go into the user, workspace or folder settings,
see [where to put them](#where-to-put-settings).

## User interface

| Setting | Type | Default | Description |
|---|---|---|---|
| `jestrunner.enableCodeLens` | boolean | `true` | Show the inline **Run** / **Debug** actions above tests. |
| `jestrunner.codeLens` | string[] | `["run", "debug"]` | Which actions to show: `run`, `debug`, `watch`, `coverage`, `current-test-coverage`. |
| `jestrunner.enableTestExplorer` | boolean | `false` | Show tests in the native Test Explorer with Run, Debug, Coverage and Update Snapshots profiles. |
| `jestrunner.testExplorerGrouping` | `folder` \| `suite` | `folder` | `suite` shows the outer `describe` blocks, each with its file, instead of folders and files. |
| `jestrunner.preserveEditorFocus` | boolean | `false` | Keep the focus in the editor when the terminal opens. |
| `jestrunner.enableDebugLogs` | boolean | `false` | Also log which configs and patterns were used to the **Jest Runner** output channel. |
| `jestrunner.maxBufferSize` | number | `50` | A Test Explorer run with more output (in MB) is stopped. |

## Test discovery

| Setting | Type | Default | Description |
|---|---|---|---|
| `jestrunner.defaultTestPatterns` | string[] | `["**/*.{test,spec}.?(c\|m)[jt]s?(x)", "**/__tests__/**/*.?(c\|m)[jt]s?(x)"]` | Globs used when a config defines no `testMatch`/`testRegex`/`include`, and for frameworks without a config (Node.js, Bun). |
| `jestrunner.disableFrameworkConfig` | boolean | `false` | Ignore `jest.config.*`, `vitest.config.*` and the other config files and use `defaultTestPatterns` only. For configs the static parser cannot read. |
| `jestrunner.disablePlaywright` | boolean | `false` | Switch the Playwright integration off. |

## Working directory and config resolution

| Setting | Type | Default | Description |
|---|---|---|---|
| `jestrunner.projectPath` | string | `""` | Run tests from this directory, absolute or relative to the workspace folder (`./packages/app`). Without `testSearchDirectories`, the Test Explorer searches only there. |
| `jestrunner.testSearchDirectories` | string[] | `[]` | Search only these directories for the Test Explorer: `["packages/app", "packages/api"]`. Empty: `projectPath`, else the workspace folder. |
| `jestrunner.changeDirectoryToWorkspaceRoot` | boolean | `true` | Change into a directory before running. Order: `projectPath`, then the directory of the nearest framework config or `package.json`, then the workspace folder. |
| `jestrunner.useNearestConfig` | boolean | `false` | Use the config file nearest above the test file, for nested projects; with `configPath` or `vitestConfigPath` set, the nearest file at that path. With `false` and no `configPath` the framework finds its config itself. |
| `jestrunner.configPath` | string or object | `""` | Jest config, relative to `projectPath` or the workspace folder. As an object it maps globs to configs, first match wins: `{"**/*.it.spec.ts": "jest.it.config.js", "**/*.spec.ts": "jest.config.js"}`. |
| `jestrunner.vitestConfigPath` | string or object | `""` | The same for Vitest. |
| `jestrunner.playwrightConfigPath` | string | `""` | Playwright config, absolute or relative to the workspace folder. |

## Commands

What Jest Runner calls in front of its own arguments. Empty uses the binary installed in the project. Bun and
Deno always run as `bun` and `deno` from `PATH`.

"Through your package manager" is `pnpm exec`, `yarn` or `npx --no-install`, depending on the lockfile.

| Setting | Default when empty | Example |
|---|---|---|
| `jestrunner.jestCommand` | `node <node_modules/jest/bin/jest.js>`, else `jest` through your package manager | `npm run test --` (Create React App), `nvm use && npx jest` |
| `jestrunner.vitestCommand` | `node <node_modules/vitest/vitest.mjs>`, else `vitest` through your package manager | `pnpm vitest` |
| `jestrunner.rstestCommand` | `node <@rstest/core bin>`, else `rstest` through your package manager | |
| `jestrunner.playwrightCommand` | `npx playwright` | `yarn playwright` |
| `jestrunner.nodeTestCommand` | `node` | `node --import tsx` |

A `*Command` may contain:

- the variables `${workspaceFolder}`, `${workspaceRoot}`, `${workspaceFolderBasename}`, `${userHome}` and
  `${env:NAME}`;
- leading environment variables (`FOO=bar npx jest`), which also apply when debugging;
- `node [options] <script>`: debugging then starts `<script>` with these options.

## Run options

Extra CLI flags for every run, in the terminal and the Test Explorer. Flags Jest Runner already adds are not
repeated.

| Setting | Example |
|---|---|
| `jestrunner.runOptions` | `["--coverage", "--colors"]`, see the [Jest CLI](https://jestjs.io/docs/cli) |
| `jestrunner.vitestRunOptions` | `["--reporter=verbose"]`, see the [Vitest CLI](https://vitest.dev/guide/cli.html); falls back to `runOptions` when unset |
| `jestrunner.rstestRunOptions` | `["--globals"]` |
| `jestrunner.playwrightRunOptions` | `["--headed"]`, see the [Playwright CLI](https://playwright.dev/docs/test-cli) |
| `jestrunner.nodeTestRunOptions` | `["--experimental-test-coverage"]` |
| `jestrunner.bunRunOptions` | `["--silent"]` |
| `jestrunner.denoRunOptions` | `["--allow-net"]` |

## Debug options

Merged into the generated [launch configuration](https://code.visualstudio.com/docs/editor/debugging#_launch-configurations):
`args`, `env`, `runtimeExecutable`, `runtimeArgs`, `console`, `skipFiles`, `sourceMaps` and other keys. Keys Jest Runner
sets per framework, such as `program`, win.

| Setting | Applies to |
|---|---|
| `jestrunner.debugOptions` | Jest |
| `jestrunner.vitestDebugOptions` | Vitest |
| `jestrunner.rstestDebugOptions` | Rstest |
| `jestrunner.playwrightDebugOptions` | Playwright |
| `jestrunner.nodeTestDebugOptions` | Node.js |
| `jestrunner.bunDebugOptions` | Bun |
| `jestrunner.denoDebugOptions` | Deno |

```json title="settings.json"
"jestrunner.debugOptions": {
  "args": ["--no-cache"],
  "env": { "TZ": "UTC" },
  "skipFiles": ["<node_internals>/**"]
}
```

> [!IMPORTANT]
> With `runtimeExecutable` in `jestrunner.debugOptions`, your `runtimeArgs` must start Jest. Jest Runner only
> appends the test's arguments: file, `-c <config>`, name filter and `jestrunner.runOptions`.

## Other

| Setting | Type | Default | Description |
|---|---|---|---|
| `jestrunner.enableESM` | boolean | `false` | Add `--experimental-vm-modules` to the `NODE_OPTIONS` of Jest runs and debug sessions for ESM projects. |

## Where to put settings

| Where | What for |
|---|---|
| User settings | Your preferences, such as `enableTestExplorer`, `codeLens` or `preserveEditorFocus` |
| `.vscode/settings.json` of the project | Project facts, such as `jestCommand`, `configPath` or `projectPath`, for every contributor |
| `.vscode/settings.json` of a folder in a multi-root workspace | What differs between folders |

```json title="packages/legacy/.vscode/settings.json"
{
  "jestrunner.jestCommand": "npm test --",
  "jestrunner.projectPath": "app"
}
```

- The settings of the folder that holds the test file apply. A file outside every folder uses the workspace and
  user settings.
- `enableTestExplorer`, `testExplorerGrouping`, `preserveEditorFocus`, `enableDebugLogs` and `maxBufferSize`
  apply to the whole window and are ignored in a folder.
- Changes apply at once, without reloading the window.
