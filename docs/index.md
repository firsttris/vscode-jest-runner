---
title: Run and debug a single test in VS Code
description: >-
  Jest Runner puts Run and Debug above every test in VS Code: Jest, Vitest, Playwright, Rstest, Bun,
  Deno and the Node.js test runner, with Test Explorer, coverage and watch mode. Zero configuration.
hide:
  - navigation
  - toc
---

<!-- The page to pass on: what Jest Runner does, in pictures. Details are on the linked pages; the
     screenshots are described under Documentation in development.md. -->

<div class="showcase-hero" markdown>

<p class="showcase-kicker">Extension for Visual Studio Code</p>

# Run the one test you are looking at.

<p class="showcase-claim">Run and Debug above every test, for Jest, Vitest, Playwright, Rstest, Bun, Deno
and the Node.js test runner. One click starts your project's own test runner, with your config, in the
terminal or the debugger.</p>

[Install from the Marketplace](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner){ .md-button .md-button--primary } [Source on GitHub](https://github.com/firsttris/vscode-jest-runner){ .md-button }

<p class="showcase-hinweis" markdown>Free and open source (MIT), also on [Open VSX](https://open-vsx.org/extension/firsttris/vscode-jest-runner) for VSCodium, Cursor and Windsurf. [All pages at a glance](overview.md)</p>

</div>

<div class="showcase-shot showcase-shot--hero" markdown>
![VS Code with a Jest test file: Run and Debug above the describe block and each test, below the terminal after a click on Run with 6 passed tests](screenshots/codelens.png#only-light){ width="1440" height="900" }
![VS Code with a Jest test file: Run and Debug above the describe block and each test, below the terminal after a click on Run with 6 passed tests](screenshots/codelens-dark.png#only-dark){ width="1440" height="900" }
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">Test Explorer</span>

## Every test in one tree

Folders, files, `describe` blocks and tests in the Testing view, with run, debug and coverage on each
node and the result at the line in the editor. `it.each` gets one entry per row, with `%s` and `$name`
filled in. Saving a file or changing a config updates the tree.

[Running & Debugging Tests](usage.md#test-explorer)
</div>
<div class="showcase-shot" markdown>
![VS Code Testing view: the tree of src, cart.test.js and the Cart block with six passed tests, three of them rows of it.each, next to the test file with green checks in the gutter](screenshots/explorer.png#only-light){ width="1440" height="900" loading="lazy" }
![VS Code Testing view: the tree of src, cart.test.js and the Cart block with six passed tests, three of them rows of it.each, next to the test file with green checks in the gutter](screenshots/explorer-dark.png#only-dark){ width="1440" height="900" loading="lazy" }
</div>
</div>

<div class="showcase-feature showcase-feature--flip" markdown>
<div markdown>
<span class="showcase-kicker">Debug</span>

## Stop at the breakpoint, not at the setup

**Debug** above a test starts the VS Code debugger with only that test: breakpoints, variables and the
call stack, no launch configuration to write. Jest, Vitest, Playwright, Rstest, Deno and Node.js use
the built-in JavaScript debugger, Bun its own extension.

[Debugging](internals/debugging.md)
</div>
<div class="showcase-shot" markdown>
![VS Code paused at a breakpoint in a Jest test: the line expect(total).toBe(34) highlighted, the variable total = 34 in the Variables view and the call stack on the left](screenshots/debug.png#only-light){ width="1440" height="900" loading="lazy" }
![VS Code paused at a breakpoint in a Jest test: the line expect(total).toBe(34) highlighted, the variable total = 34 in the Variables view and the call stack on the left](screenshots/debug-dark.png#only-dark){ width="1440" height="900" loading="lazy" }
</div>
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">Coverage</span>

## The line no test reaches

The **Coverage** profile of the Test Explorer reads the report of your framework back into VS Code:
covered and missed lines in the editor, percentages per file in the Test Coverage view. For Jest, Vitest,
Rstest, Bun, Deno and Node.js.

[Coverage](usage.md#coverage)
</div>
<div class="showcase-shot" markdown>
![VS Code after a coverage run: cart.js with covered lines marked green and one missed line marked red, the Test Coverage view with 90.48 % for cart.js](screenshots/coverage.png#only-light){ width="1440" height="900" loading="lazy" }
![VS Code after a coverage run: cart.js with covered lines marked green and one missed line marked red, the Test Coverage view with 90.48 % for cart.js](screenshots/coverage-dark.png#only-dark){ width="1440" height="900" loading="lazy" }
</div>
</div>

<div class="showcase-center" markdown>

<span class="showcase-kicker">Frameworks</span>

## Seven test runners, detected per file

</div>

<div class="showcase-cards" markdown>
<div markdown>
**Jest**

`jest.config.*`, the `jest` key in `package.json`, `projects`, `testMatch` and `testRegex`.
[Jest](frameworks.md#jest)
</div>
<div markdown>
**Vitest**

`vitest.config.*` or `vite.config.*` with a `test` section, `include`, `exclude` and projects.
[Vitest](frameworks.md#vitest)
</div>
<div markdown>
**Playwright**

`@playwright/test` imports and `playwright.config.*` with `testDir`; filtered with `-g`.
[Playwright](frameworks.md#playwright)
</div>
<div markdown>
**Rstest**

`@rstest/core` imports and `rstest.config.*` with `include`, `exclude` and projects.
[Rstest](frameworks.md#rstest)
</div>
<div markdown>
**Bun**

`bun:test` imports and `bun.lock`; debugging through the Bun extension.
[Bun](frameworks.md#bun)
</div>
<div markdown>
**Deno**

`Deno.test`, `@std/assert` and `deno.json` with `test.include`; BDD with `describe` and `it`.
[Deno](frameworks.md#deno)
</div>
<div markdown>
**Node.js test runner**

`node:test` imports, with a reporter of its own and a TAP fallback.
[Node.js](frameworks.md#nodejs-test-runner)
</div>
<div markdown>
**And what wraps them**

Create React App, Nx, Next.js, NestJS, Vite and TanStack Start, through a custom command where needed.
[Recipes](recipes.md)
</div>
</div>

<div class="showcase-center" markdown>

## And why Jest Runner?

<p class="showcase-claim">It runs exactly the test you ask for, the way your CI runs it.</p>

</div>

<div class="showcase-cards showcase-cards--sechs" markdown>
<div markdown>
**The real CLI**

Your `jest`, `vitest` or `playwright` from `node_modules`, with your config. Nothing is emulated.
</div>
<div markdown>
**Zero configuration**

Config files are read to find the tests; most projects need no setting at all.
</div>
<div markdown>
**Runs when you click**

No test process in the background and no run on save: a test runs when you ask for it.
</div>
<div markdown>
**Monorepos**

A config per package, Jest and Vitest side by side, glob-to-config mappings.
[Recipes](recipes.md#monorepo-with-jest-and-vitest-packages)
</div>
<div markdown>
**Windows, macOS, Linux**

Quoting for PowerShell, cmd.exe and Git Bash, tested end to end on all three.
</div>
<div markdown>
**Open source**

MIT license; issues and pull requests welcome. [Development](development.md)
</div>
</div>

<div class="showcase-hero" markdown>

## Your tests. <span class="showcase-akzent">One click away.</span>

<p class="showcase-claim">Install it from the Extensions view (search for Jest Runner) or from the command line, then open a test file:</p>

```bash
code --install-extension firsttris.vscode-jest-runner
```

[Install from the Marketplace](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner){ .md-button .md-button--primary } [Getting Started](getting-started.md){ .md-button }

</div>
