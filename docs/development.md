# Development & Release

## Prerequisites

- Node.js 26 (the version CI uses) and npm
- VS Code 1.100 or newer to run the extension
- For the documentation: Python 3 and `pip install -r requirements-docs.txt`

## Set up

```bash
git clone https://github.com/firsttris/vscode-jest-runner.git
cd vscode-jest-runner
npm ci
```

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Bundles `src/extension.ts` with Vite into `dist/extension.js` (CommonJS, minified, Node 18 target; `vscode` and Node built-ins external) |
| `npm run watch` | The same in watch mode |
| `npm test` | Unit tests in `src/test/` with Jest |
| `npm run test:e2e` | End-to-end tests in `src/e2e/` that spawn real processes of every framework |
| `npm run test:smoke` | Smoke test in `src/e2e/smoke/` that starts a real VS Code with the built extension (needs a display) |
| `npm run typecheck` | `tsc --noEmit` for the sources and, with `tsconfig.test.json`, for the tests |
| `npm run lint` / `npm run lint:fix` | Biome: lint and import organization, with `--write` to fix |
| `npm run format:fix` | Biome formatter (tabs, single quotes) |
| `npm run package` | `vsce package` → a `.vsix` to install locally |
| `npm run release:patch\|minor\|major` | `npm version`, which pushes the tag and starts the release workflow |
| `zensical serve` | The documentation at http://127.0.0.1:8000 with live reload |

## Debug the extension

Press ++f5++ (**Run Extension**): the `npm: build` task runs and a second VS Code window opens with the
extension loaded from `dist/`. **Run Extension (Watch)** rebuilds on every change; reload the window
(**Developer: Reload Window**) to pick it up. **Extension examples** opens the `examples/` folder with a test
file so you have something to click.

The **Jest Runner** output channel in the development window shows the extension's own logs; set
`"jestrunner.enableDebugLogs": true` in that window for the verbose version.

## Tests

### Unit tests (`src/test/`)

Jest with `babel-jest` (TypeScript preset, CommonJS modules). The `vscode` module is replaced by
`src/test/__mocks__/vscode.ts`, a hand-written mock of the API the extension uses (workspace, window,
commands, tests, debug, `Uri`, `Range`, `TestItem` collections, configuration). The reporter templates'
`?raw` imports are mapped to the files via `moduleNameMapper` and a transform that returns the source as a
string.

Conventions:

- one `*.test.ts` per behavior area, named after the module (`testRunnerConfig.*.test.ts`,
  `TestController.*.test.ts`, `testDetection/*.test.ts`),
- the file system is mocked where detection is tested; real temp directories where parsing is tested,
- `src/test/testControllerSetup.ts` builds a controller with mocked dependencies for the Test Explorer tests,
- framework-specific behavior (arguments, config resolution, detection heuristics, Windows quoting) always has
  a test of its own; a bug fix comes with a regression test.

### End-to-end tests (`src/e2e/`)

They write small test projects to a temp directory and run them through `TestRunExecutor` and `TestRunner` with
the real `spawn`, which covers what mocks cannot: quoting, reporters loaded from the temp directory, result
matching of real output, killing the process tree on cancel. CI runs them on Ubuntu, Windows and macOS.

| File | What it covers |
|---|---|
| `runners.e2e.test.ts` | Test Explorer runs of Jest and Vitest: special test names, symlinked workspaces, cancel |
| `terminal.e2e.test.ts` | Terminal commands for Jest and Vitest in cmd.exe, PowerShell, Git Bash, bash and zsh |
| `nodeTest`, `bun`, `deno`, `playwright`, `rstest` `.e2e.test.ts` | The same checks for each framework, from `frameworks.ts`: detection, a whole file, one selected test, the terminal command |
| `support.ts` | The shared workspace and helpers |

Jest, Vitest, Playwright and Rstest come from this repository's `node_modules`; the Playwright tests use no page,
so no browser is needed. `bun` and `deno` have to be on the `PATH`: locally their tests are skipped with a
warning when they are not, in CI (`CI` is set) they fail.

### Smoke test (`src/e2e/smoke/`)

`npm run test:smoke` builds the extension, downloads VS Code to `.vscode-test/` and opens a small Jest project in
it. `suite.ts` runs in the extension host and checks what the mock can only assume: the extension activates, all
commands are registered, CodeLenses appear, and a run from the Test Explorer reaches Jest. Set `VSCODE_VERSION`
(e.g. `1.100.0`) for another version than the latest stable one. Without a display use `xvfb-run -a npm run
test:smoke`, as CI does on Ubuntu.

## Continuous integration

`.github/workflows/`:

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | push to `master`, pull requests (not drafts), called by `release.yml`; skipped for documentation-only changes | matrix Ubuntu / Windows / macOS with Node 26: `npm ci`; on Ubuntu lint, typecheck and unit tests with coverage (uploaded to Codecov on `master`); unit tests on the others; e2e tests everywhere (with Bun and Deno installed); the smoke test in VS Code on Ubuntu; then a build job that packages the `.vsix` and uploads it as an artifact |
| `release.yml` | a `v*` tag, or by hand | runs `ci.yml`, creates the GitHub release with the `.vsix` and publishes to the Visual Studio Marketplace and Open VSX through the shared workflows in [firsttris/workflows](https://github.com/firsttris/workflows) |
| `bump.yml` | by hand, choose patch / minor / major | bumps `package.json`, tags, and thereby starts `release.yml` |
| `docs.yml` | push to `master` touching `docs/`, `overrides/`, `mkdocs.yml`, `requirements-docs.txt` or the workflow; pull requests (build only); by hand | `zensical build --strict` and deployment to GitHub Pages |

## Release

1. Make sure `master` is green.
2. Either run **Bump version** in the Actions tab and pick the increment, or locally
   `npm run release:patch` (or `minor` / `major`), which runs `npm version` and pushes the tag.
3. The tag starts `release.yml`: checks, GitHub release with the `.vsix`, publish to both marketplaces.
   Versions already published are skipped, so re-running on an existing tag is safe.

The version in `package.json` is the single source of truth; `CHANGELOG.md` is maintained by hand for
notable releases.

## Documentation

The site is built from `docs/` with [Zensical](https://zensical.org/), the successor of MkDocs Material, which
reads `mkdocs.yml` as it is:

```bash
pip install -r requirements-docs.txt
zensical serve           # live preview
zensical build --strict  # what CI runs; fails on broken links and missing pages
```

`mkdocs.yml` holds the navigation; add a page there when you add a file. Pages use plain Markdown with
admonitions (`!!! tip`), tabs (`=== "Title"`), Mermaid diagrams and key labels (`++ctrl+shift+p++`). Relative
links between pages (`[x](usage.md)`) work both on GitHub and on the site, which is why `use_directory_urls`
is off. Documentation-only changes do not trigger the CI build.

The home page `docs/index.md` is the product page (styles in `docs/assets/stylesheets/startseite.css`); the
former overview is `docs/overview.md`. `overrides/main.html` adds the preview picture for shared links
(`docs/assets/social-preview.png`) to every page and structured data (JSON-LD) to the home page.

The screenshots in `docs/screenshots/` are VS Code windows of 1440 × 900 with a small Jest project (a cart
module and its tests), each in the themes *Default Light Modern* (`codelens.png`) and *Default Dark Modern*
(`codelens-dark.png`). The home page shows the one that matches the color scheme; the README, which the
Marketplace and Open VSX show as well, uses the dark ones, because neither renders a `<picture>` element.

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
