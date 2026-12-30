---
description: >-
  Ready-made Jest Runner settings for Create React App, monorepos, several configs, nvm, ESM, TypeScript and Playwright.
---

# Recipes

Settings to copy for common setups. Unless a recipe says otherwise, they go into `.vscode/settings.json` of your
project.

## Create React App and other wrappers

`react-scripts test` wraps Jest, so run the wrapper and point the debugger at its binary:

```json
"jestrunner.jestCommand": "npm run test --",
"jestrunner.debugOptions": {
  "runtimeExecutable": "${workspaceRoot}/node_modules/.bin/react-scripts",
  "runtimeArgs": ["test", "${fileBasename}", "--runInBand", "--no-cache", "--watchAll=false"]
}
```

This works for any script that ends up running Jest.

## Nx, Next.js, NestJS, Vite, TanStack Start

No settings needed: the nearest Jest or Vitest config above the test file is used, and tests run from the
package folder. In Nx you only need `jestrunner.useNearestConfig` if you also set `jestrunner.configPath`.

## Monorepo with Jest and Vitest packages

Nothing to configure. `packages/api` on Jest and `packages/web` on Vitest work side by side; a Test Explorer
run across both starts one process per package.

## Several Jest configs in one package

Map globs to configs. The first match wins, so put specific globs first:

```json
"jestrunner.configPath": {
  "**/*.it.spec.ts": "./jest.integration.config.js",
  "**/*.e2e.spec.ts": "./jest.e2e.config.js",
  "**/*.spec.ts": "./jest.unit.config.js"
}
```

Paths are relative to `jestrunner.projectPath` or the workspace folder. `jestrunner.vitestConfigPath` takes the
same mapping.

## Nested projects with their own config

Use the config closest to the test file, with the root config as fallback:

```json
"jestrunner.configPath": "jest.config.js",
"jestrunner.useNearestConfig": true
```

## Run from a sub folder

When the tests live in a sub project of the workspace:

```json
"jestrunner.projectPath": "./backend"
```

Tests run from `backend/`, configs are resolved relative to it, and the Test Explorer only searches below it.

## Node version managers (nvm, fnm, volta)

`nvm use && npx jest` only works for runs in the terminal: the Test Explorer and the debugger use no shell. Name
the Node binary in the command instead, which works for all three:

```json
"jestrunner.jestCommand": "${userHome}/.nvm/versions/node/v22.11.0/bin/node \"${workspaceFolder}/node_modules/jest/bin/jest.js\""
```

`jestrunner.vitestCommand` works the same with the quoted path to `node_modules/vitest/vitest.mjs`; `jestrunner.nodeTestCommand` is
just the path to `node`. With Jest, keep the debugger in one process:

```json
"jestrunner.debugOptions": { "args": ["--runInBand"] }
```

## ESM projects on Jest

```json
"jestrunner.enableESM": true
```

This adds `--experimental-vm-modules` to `NODE_OPTIONS` for runs and debugging and keeps what is there. Or put
the flag into the command, which the debugger understands too:

```json
"jestrunner.jestCommand": "node --experimental-vm-modules \"${workspaceFolder}/node_modules/jest/bin/jest.js\""
```

## TypeScript on the Node.js test runner

```json
"jestrunner.nodeTestCommand": "node --import tsx"
```

Runs become `node --import tsx --test <file>`; debugging uses the same arguments.

## Environment variables for a run

Prefix the command:

```json
"jestrunner.vitestCommand": "TZ=UTC DEBUG=app:* npx vitest"
```

The Test Explorer and the debugger set the variables themselves. A terminal run hands the line to your shell, so
there this form needs bash, zsh or Git Bash. For the debugger alone, use `env` in the `*DebugOptions`.

## Coverage of the file under test only

```json
"jestrunner.codeLens": ["run", "debug", "current-test-coverage"]
```

For `src/user.test.ts` Jest runs with `--collectCoverageFrom '**/user.ts'`, or with the test file's folder if
there is no such file. Vitest and Rstest get `--coverage.include`, Node.js `--test-coverage-include`. Bun, Deno
and Playwright have no such option, so they show no action.

## Playwright: headed runs and a custom config

```json
"jestrunner.playwrightRunOptions": ["--headed", "--project=chromium"],
"jestrunner.playwrightConfigPath": "e2e/playwright.config.ts"
```

To hide Playwright specs, for example when the official Playwright extension runs them:

```json
"jestrunner.disablePlaywright": true
```

## A config the parser cannot read

If your config is built at runtime (package imports, function calls, conditions), say which files are tests:

```json
"jestrunner.disableFrameworkConfig": true,
"jestrunner.defaultTestPatterns": ["src/**/*.spec.ts", "tests/**/*.ts"]
```

Frameworks and commands are still detected; only the file patterns are replaced.

## Windows: PowerShell, cmd.exe and Git Bash

Nothing to configure. Test names are quoted for your terminal's shell: single quotes for PowerShell and Git Bash
(`$`, backticks and `%` stay literal), doubled quotes and `^%` for cmd.exe.

If a name still arrives mangled, check which shell `terminal.integrated.defaultProfile.windows` selects.

## Keyboard-only workflow

```json title="keybindings.json"
{ "key": "alt+1", "command": "extension.runJest" },
{ "key": "alt+2", "command": "extension.debugJest" },
{ "key": "alt+3", "command": "extension.runJestFile" },
{ "key": "alt+4", "command": "extension.runPrevJest" }
```

With `"jestrunner.preserveEditorFocus": true` the cursor stays in the editor.
