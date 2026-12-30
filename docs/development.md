---
description: >-
  Build, test and debug the Jest Runner extension, its CI, the release process, the docs website and project conventions.
---

# Development & Release

Build, test and release the extension.

## Prerequisites

- Node.js 26 (the version CI uses) and npm
- VS Code 1.100 or newer to run the extension
- For the documentation website: [Bun](https://bun.sh/)

## Set up

```bash
git clone https://github.com/firsttris/vscode-jest-runner.git
cd vscode-jest-runner
npm ci
```

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Vite bundle `dist/extension.js` (CommonJS, minified, Node 18 target; `vscode` and Node built-ins external) |
| `npm run watch` | The same in watch mode |
| `npm test` | Unit tests in `src/test/` with Jest |
| `npm run test:e2e` | End-to-end tests in `src/e2e/` that spawn real processes of every framework |
| `npm run test:smoke` | Smoke test in `src/e2e/smoke/` that starts a real VS Code with the built extension (needs a display) |
| `npm run typecheck` | `tsc --noEmit` for the sources and, with `tsconfig.test.json`, for the tests |
| `npm run lint` / `npm run lint:fix` | Biome: lint and import organization, with `--write` to fix |
| `npm run format:fix` | Biome formatter (tabs, single quotes) |
| `npm run package` | `vsce package` → a `.vsix` to install locally |
| `npm run release:patch\|minor\|major` | `npm version`, which pushes the tag and starts the release workflow |
| `bun run dev` (in `website/`) | The documentation website with live reload |

## Debug the extension

Press <kbd>F5</kbd>: a second VS Code window opens with the extension from `dist/`. Launch configurations:

| Configuration | What it does |
|---|---|
| **Run Extension** | Runs the `npm: build` task first |
| **Run Extension (Watch)** | Rebuilds on every change; pick it up with **Developer: Reload Window** |
| **Extension examples** | Opens `examples/` with a test file to click |

Logs: the **Jest Runner** output channel of that window, verbose with `"jestrunner.enableDebugLogs": true`.

## Tests

### Unit tests (`src/test/`)

Jest with `babel-jest` (TypeScript preset, CommonJS modules).

- `vscode` is a hand-written mock: `src/test/__mocks__/vscode.ts`.
- The reporter templates' `?raw` imports are mapped by `moduleNameMapper` and a transform in `jest.config.js`.

Conventions:

- one `*.test.ts` per behavior area, named after the module (`testRunnerConfig.*.test.ts`,
  `TestController.*.test.ts`, `testDetection/*.test.ts`),
- the file system is mocked where detection is tested; real temp directories where parsing is tested,
- `src/test/testControllerSetup.ts` builds a controller with mocked dependencies for the Test Explorer tests,
- framework-specific behavior (arguments, config resolution, detection heuristics, Windows quoting) always has
  a test of its own; a bug fix comes with a regression test.

### End-to-end tests (`src/e2e/`)

Small projects in a temp directory, run for real through `TestRunExecutor` and `TestRunner`: quoting,
reporters, result matching and cancelling. CI runs them on Ubuntu, Windows and macOS.

| File | What it covers |
|---|---|
| `runners.e2e.test.ts` | Test Explorer runs of Jest and Vitest: special test names, symlinked workspaces, cancel |
| `terminal.e2e.test.ts` | Terminal commands for Jest and Vitest in cmd.exe, PowerShell, Git Bash, bash and zsh |
| `nodeTest`, `bun`, `deno`, `playwright`, `rstest` `.e2e.test.ts` | The same checks for each framework, from `frameworks.ts`: detection, a whole file, one selected test, the terminal command |
| `support.ts` | The shared workspace and helpers |

- Jest, Vitest, Playwright and Rstest come from `node_modules`; no browser is needed.
- `bun` and `deno` must be on the `PATH`. Without them their tests are skipped locally and fail in CI (`CI` set).

### Smoke test (`src/e2e/smoke/`)

`npm run test:smoke` downloads VS Code to `.vscode-test/` and opens a small Jest project in it. `suite.ts`
checks that the extension activates, registers its commands, shows CodeLenses and runs a test from the Test
Explorer.

- Another VS Code version: `VSCODE_VERSION=1.100.0`.
- Without a display: `xvfb-run -a npm run test:smoke`, as in CI.

## Continuous integration

`.github/workflows/`:

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | push to `master`, pull requests (not drafts), called by `release.yml`; skipped for documentation-only changes | unit and e2e tests with Node 26 on Ubuntu, Windows and macOS; lint, typecheck, coverage (to Codecov on `master`) and smoke test on Ubuntu; then packages the `.vsix` as an artifact |
| `release.yml` | a `v*` tag, or by hand | runs `ci.yml`, creates the GitHub release with the `.vsix` and publishes to the Visual Studio Marketplace and Open VSX through the shared workflows in [firsttris/workflows](https://github.com/firsttris/workflows) |
| `bump.yml` | by hand, choose patch / minor / major | bumps `package.json`, tags, and thereby starts `release.yml` |
| `docs.yml` | push to `master` or pull request touching `docs/`, `website/` or the workflow; by hand | builds and checks the website; deploys to GitHub Pages (not for pull requests) |

## Release

1. Make sure `master` is green.
2. Either run **Bump version** in the Actions tab and pick the increment, or locally
   `npm run release:patch` (or `minor` / `major`), which runs `npm version` and pushes the tag.
3. The tag starts `release.yml`: checks, GitHub release with the `.vsix`, publish to both marketplaces.
   Versions already published are skipped, so re-running on an existing tag is safe.

The version in `package.json` is the single source of truth; `CHANGELOG.md` is maintained by hand for
notable releases.

## Documentation

The pages are in `docs/`; `website/` builds them with [Astro Starlight](https://starlight.astro.build/) and the
shared package [@speicherstadt/docs](https://github.com/Speicherstadt/bausteine/tree/main/packages/docs):

```bash
cd website
bun install
bun run dev         # live preview
bun run build       # what CI runs, then:
bun run typecheck
bun run check:dist  # broken links and anchors, data for search engines
```

- A new page needs a `description:` in its front matter and an entry in `website/src/nav.ts`.
- The start page `index.md` and `overview.md` also exist in German (`docs/de/`); change both together.
- Pages use plain Markdown with note boxes (`> [!TIP]`) and Mermaid diagrams.
- Link pages relatively (`[x](usage.md)`), so links work on GitHub and on the website.
- Documentation-only changes do not trigger the CI build.
- The preview picture of shared links is `docs/assets/social-preview.png` (`website/astro.config.ts`).

Screenshots in `docs/screenshots/`:

- VS Code windows of 1440 × 900 with a small Jest project (a cart module and its tests);
- each in *Default Light Modern* (`codelens.png`) and *Default Dark Modern* (`codelens-dark.png`);
- the README uses the dark ones, as the Marketplace and Open VSX render no `<picture>`.

## Adding a framework

The order that keeps the layers consistent:

1. `testDetection/frameworkDefinitions.ts`: name, config files, binary name.
2. `testDetection/frameworkDetection.ts`: a content check (import or call pattern) if the framework can be
   recognized from the file; `isFrameworkUsedIn` and `detectTestFramework` pick up the definition.
3. `testDetection/configParsers/<name>Parser.ts` and `testFileDetection.ts`: which patterns the config
   contributes.
4. `frameworkAdapters.ts`: the single-file arguments, including the name filter flag; then the entry in
   `frameworks.ts` that ties command, config, options and arguments together.
5. `testRunnerConfig.ts` and `config/Settings.ts` (plus `package.json` `contributes.configuration`): command,
   run options and debug options settings.
6. `execution/TestArgumentBuilder.ts`: the batched strategy with the reporter or output format the Test
   Explorer will read, and `testResultProcessor.ts` if a new parser is needed.
7. `debug/DebugConfigurationProvider.ts`: the launch configuration.
8. `coverageProvider.ts`: how its coverage report is found.
9. Tests for each step, an end-to-end test (`src/e2e/<name>.e2e.test.ts`), a row in [Supported Test Frameworks](frameworks.md) and the settings in the
   [Settings Reference](configuration.md).

## Conventions

- TypeScript strict mode; tabs and single quotes (Biome enforces both).
- Pure functions where possible (adapters, parsers, matchers); classes for things with lifecycle (terminal,
  controller, watchers).
- Every `vscode` dependency behind a seam that the mock can serve; no partial real API in tests.
- Log through `utils/Logger.ts`, never `console`.
- Commit messages describe the change for the changelog reader (`fix: ...`, `CI: ...`, `feat: ...`).
