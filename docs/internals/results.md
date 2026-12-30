---
description: >-
  How test results get from the runner into the Test Explorer: injected reporters, JSON, JUnit and TAP.
---

# Reporters & Result Matching

How the output of a Test Explorer run becomes passed, failed (with message and location), skipped or errored test
items: injected reporters, a framing protocol, fallback parsers and matching.

## The common shape: `JestResults`

Every path ends in one structure (`src/testResultTypes.ts`), modelled on Jest's `--json` output, so
`testResultProcessor` and `TestMatcher` know no framework.

```typescript
interface JestResults {
  success: boolean;
  numTotalTests, numPassedTests, numFailedTests, numPendingTests: number;
  numTotalTestSuites, numPassedTestSuites, numFailedTestSuites, numPendingTestSuites: number;
  testResults: Array<{
    name: string;                 // the test file (absolute, or relative for some JUnit reports)
    status: string;               // 'passed' | 'failed'
    message: string;              // file-level error, e.g. an import error
    assertionResults: Array<{
      ancestorTitles: string[];   // describe names, outermost first
      title: string;              // the test's own name
      fullName?: string;          // ancestors + title joined with spaces
      status: 'passed' | 'failed' | 'skipped' | 'pending' | 'todo';
      duration?: number;
      failureMessages?: string[];
      diff?: { expected: string; actual: string };  // compared values, from the injected reporters
      location?: { line: number; column: number } | null;
    }>;
  }>;
}
```

## Injected reporters

The four templates in `src/reporters/` are bundled as strings (Vite `?raw` import) and written to
`<tmp>/vscode-jest-runner-reporters/` by `getReporterPaths()` (`reporterPaths.ts`) unless up to date:

| File | Framework API | Passed as |
|---|---|---|
| `jest-reporter.cjs` | Jest reporter class, `onRunComplete(contexts, results)` | `--reporters default --reporters <path>` |
| `vitest-reporter.cjs` | Vitest reporter object, `onTestRunEnd(testModules)` (Vitest 4+) or `onFinished(files)` (older) | `--reporter=default --reporter=<path>` |
| `node-reporter.mjs` | `node:test` async generator reporter over `test:pass` / `test:fail` / `test:skip` / `test:todo` | `--test-reporter <path> --test-reporter-destination stdout` |
| `playwright-reporter.cjs` | Playwright reporter class, `onBegin(config, suite)`, `onError`, `onEnd` | environment variable `PW_TEST_REPORTER`, which adds it to the config's reporters |

Each maps the framework's results to `JestResults` and writes **one framed message** to stdout.

- **Jest**: a suite with a `testExecError` counts as failed.
- **Vitest**: collects file-level `errors`.
- **Node.js**: takes `Expected` / `Received` from assertion errors. In Test Explorer runs (`JSTR_SESSION_ID` set) it
  also prints a line per finished test and the tests' logs, which Node hands to reporters. On Windows its path is
  passed as a `file://` URL, because `--test-reporter` takes a module specifier.
- **Playwright**: combines a test's runs in several projects (`failed` before `passed` before `skipped`) and prefixes
  messages with the project. Errors outside tests (unloadable file, failed global setup) become a result without a
  file name, the message of every test that did not run.

A test that failed in exactly one comparison gets a `diff`: Jest from the matcher's `expected` / `actual`, Vitest
from its prepared texts, Node.js from an equality `AssertionError`. None for `.not`, Jest's asymmetric matchers
(`expect.any()`), values that look the same as text or are longer than 100,000 characters.

## The framing protocol (`reporting/structuredOutput.ts`)

```
@@JTR_START::<sessionId>::<type>::<length>::<json>@@JTR_END::<sessionId>::<type>
```

- `sessionId`: the `JSTR_SESSION_ID` UUID of the run, so output of other runs or nested runners is ignored.
- `type`: `results`.
- `length`: the JSON's length in UTF-16 code units, so the payload is sliced without scanning it for the end marker.

`extractStructuredMessages(buffer, sessionId)` runs on every stdout chunk and returns the messages plus the
**unconsumed tail** (an incomplete message or a split start marker). Markers that do not validate are skipped.
`parseStructuredResults(output, sessionId)` is the one-shot variant.

## Fallback parsers (`src/parsers/`)

Without a structured block (reporter failed to load, output suppressed, no reporter API),
`processTestResults(output, tests, run, framework, sessionId)` chooses:

| Framework | Parser | Source |
|---|---|---|
| node-test | `tapParser.parseTapOutput` | TAP: `# Subtest:` nesting, `ok`/`not ok`, `# SKIP`/`# TODO`, YAML diagnostics with `error`, `expected`, `actual`, `location` |
| vitest | `OutputParser.parseVitestOutput` | JSON in the Jest shape, if run options add `--reporter=json` |
| bun, deno, rstest | `junitParser.parseJUnitXML` | JUnit XML: `<testcase name file/classname>`, `<failure>`, `<skipped>`; names containing `>` are split into ancestors and title |
| jest and anything else, also bun, deno, rstest without XML | `OutputParser.parseJestOutput` | the `--json` output, found by brace matching from `{"numFailedTestSuites"`, `{"testResults"` or `{"numTotalTestSuites"` even between logs |

If none yields a result, `processTestResultsFallback` searches the text for pass and fail indicators (`PASS`, `✓`,
`FAIL`, `●`, `AssertionError`, ...) and marks the tests accordingly, or errors them with a hint to run from the
terminal.

## Applying results to test items (`testResultProcessor.ts`)

`processTestResultsFromParsed(results, tests, run)`:

1. Flatten all assertion results, each with its file name.
2. **File scoping**: a test only considers results of its own file.
   - Paths are compared normalized, without case on Windows, and with symlinks resolved (`realpathSync.native`), so
     `/var/...` and `/private/var/...` on macOS match. Relative paths (some JUnit reports) match by suffix.
   - A file without results of its own may use **unattributed** ones (no or unknown file name, as with TAP), never
     another requested file's.
3. `findPotentialMatchesIn(candidates, test)` (`matchers/TestMatcher.ts`) returns the possible results.
4. No match: failed with the file's message if the file failed as a whole (import error), else skipped.
5. Several matches for a template label (`%s`, `$name`) are combined (`reportTemplateTestResult`): failed if any
   failed, durations summed, messages joined with their titles.
6. Otherwise `findBestMatch` prefers an unused result on the same line, then any unused one, so two tests with the
   same name take different results.
7. `reportTestResult` calls `run.passed`, `run.failed` (message located at the reported line; `TestMessage.diff`
   when there is a `diff`) or `run.skipped`.

## Matching rules (`matchers/TestMatcher.ts`)

A result `r` matches a test item `t` (`matchesTest`) when any of these holds:

- `r.title === t.label`, or `t.label` with template variables (`%s`, `$x`, `${x}`) turned into `(.*?)` matches
  `r.title`;
- `r.title` or the full path `ancestors + title` equals `t.label` plus a ` (n)` retry suffix;
- `r.fullName === t.label`;
- the full path matches the templated label.

Then:

- `preferSameAncestors` keeps results whose `ancestorTitles` equal the item's parent labels, or at least end with
  them, so `works` in `describe('a')` does not take the result of `works` in `describe('b')`.
- Without a match, `matchesShortName` compares the last word of the label with the title, for cleaned labels
  (`Foo.prototype.bar.name` → `bar`), never for labels that are only a template variable.
- A label that is only a template variable (`it('%s', ...)`) matches by ancestors alone.
