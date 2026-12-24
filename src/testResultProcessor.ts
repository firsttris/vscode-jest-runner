import { realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import * as vscode from 'vscode';
import {
	findBestMatch,
	findPotentialMatchesIn,
	hasTemplateVariable,
	type IndexedResult,
} from './matchers/TestMatcher';
import { parseJUnitXML } from './parsers/junitParser';
import { parseJestOutput, parseVitestOutput } from './parsers/OutputParser';
import { parseTapOutput } from './parsers/tapParser';
import { parseStructuredResults } from './reporting/structuredOutput';
import type { TestFrameworkName } from './testDetection/frameworkDefinitions';
import type { JestAssertionResult, JestResults } from './testResultTypes';
import { logWarning } from './utils/Logger';
import { isWindows, normalizePath } from './utils/PathUtils';
import { stripAnsi } from './utils/ShellUtils';

export function processTestResults(
	output: string,
	tests: vscode.TestItem[],
	run: vscode.TestRun,
	framework: TestFrameworkName,
	sessionId?: string,
): void {
	const structured = parseStructuredResults(output, sessionId);
	if (structured) {
		processTestResultsFromParsed(structured, tests, run);
		return;
	}

	let results: JestResults | undefined;

	if (framework === 'node-test') {
		const filePath = tests[0]?.uri?.fsPath || '';
		results = parseTapOutput(output, filePath);
	} else if (framework === 'vitest') {
		results = parseVitestOutput(output);
	} else {
		if (framework === 'bun' || framework === 'deno' || framework === 'rstest') {
			if (output.includes('<testsuites') || output.includes('<testsuite')) {
				results = parseJUnitXML(output);
			}
		}

		if (!results) {
			results = parseJestOutput(output);
		}
	}

	if (results) {
		processTestResultsFromParsed(results, tests, run);
	} else {
		processTestResultsFallback(output, tests, run);
	}
}

const aggregateStatus = (
	results: JestAssertionResult[],
): 'failed' | 'passed' | 'skipped' => {
	const hasFailed = results.some((r) => r.status === 'failed');
	const hasPassed = results.some((r) => r.status === 'passed');
	return hasFailed ? 'failed' : hasPassed ? 'passed' : 'skipped';
};

const buildFailureMessage = (failedResults: JestAssertionResult[]): string =>
	failedResults
		.flatMap((r, i) =>
			(r.failureMessages || ['Test failed']).map(
				(msg) => `[${r.title || i + 1}]: ${msg}`,
			),
		)
		.join('\n\n');

/** Message with a diff view when the failure compared two known values. */
const createFailureMessage = (
	text: string,
	diff: JestAssertionResult['diff'],
): vscode.TestMessage =>
	diff
		? vscode.TestMessage.diff(text, diff.expected, diff.actual)
		: new vscode.TestMessage(text);

const reportTestResult = (
	run: vscode.TestRun,
	test: vscode.TestItem,
	result: JestAssertionResult | undefined,
): void => {
	if (!result) {
		run.skipped(test);
		return;
	}

	switch (result.status) {
		case 'passed':
			run.passed(test, result.duration);
			break;
		case 'failed': {
			const message = createFailureMessage(
				result.failureMessages?.join('\n') || 'Test failed',
				result.diff,
			);
			if (result.location && test.uri) {
				message.location = new vscode.Location(
					test.uri,
					new vscode.Position(result.location.line - 1, result.location.column),
				);
			}
			run.failed(test, message, result.duration);
			break;
		}
		default:
			run.skipped(test);
	}
};

const reportTemplateTestResult = (
	run: vscode.TestRun,
	test: vscode.TestItem,
	matches: IndexedResult[],
): void => {
	const results = matches.map((m) => m.result);
	const status = aggregateStatus(results);
	const totalDuration = results.reduce((sum, r) => sum + (r.duration ?? 0), 0);

	switch (status) {
		case 'failed': {
			const failedResults = results.filter((r) => r.status === 'failed');
			const message = createFailureMessage(
				buildFailureMessage(failedResults),
				failedResults.length === 1 ? failedResults[0].diff : undefined,
			);
			const firstFailedWithLocation = failedResults.find((r) => r.location);
			if (firstFailedWithLocation?.location && test.uri) {
				message.location = new vscode.Location(
					test.uri,
					new vscode.Position(
						firstFailedWithLocation.location.line - 1,
						firstFailedWithLocation.location.column,
					),
				);
			}
			run.failed(test, message, totalDuration);
			break;
		}
		case 'passed':
			run.passed(test, totalDuration);
			break;
		default:
			run.skipped(test);
	}
};

type FileIndexedResult = IndexedResult & { file: string };

/**
 * Windows paths are case-insensitive: VS Code keeps the casing the folder
 * was opened with, while runners report the real one.
 */
const toComparablePath = (path: string): string => {
	const comparable = normalizePath(path)
		.replace(/\\/g, '/')
		.replace(/^\.\//, '');
	return isWindows() ? comparable.toLowerCase() : comparable;
};

type SameFileCheck = (resultFile: string, testFile: string) => boolean;

/**
 * Creates the check whether a result's file name refers to `testFile`.
 * Runners report absolute paths, but JUnit reports may use paths relative to
 * the working directory. Runners also resolve symlinks, while VS Code keeps
 * the path the workspace was opened with (e.g. /var on macOS, which links to
 * /private/var), so differing absolute paths are compared resolved too.
 */
const createSameFileCheck = (): SameFileCheck => {
	const resolved = new Map<string, string>();
	const toResolvedPath = (path: string): string => {
		let resolvedPath = resolved.get(path);
		if (resolvedPath === undefined) {
			try {
				resolvedPath = toComparablePath(realpathSync.native(path));
			} catch {
				resolvedPath = toComparablePath(path);
			}
			resolved.set(path, resolvedPath);
		}
		return resolvedPath;
	};

	return (resultFile, testFile) => {
		if (!resultFile) return false;
		const result = toComparablePath(resultFile);
		const test = toComparablePath(testFile);
		if (result === test) return true;
		if (!isAbsolute(resultFile)) return test.endsWith(`/${result}`);
		return toResolvedPath(resultFile) === toResolvedPath(testFile);
	};
};

/**
 * Tests with the same name in different files must not pick up each other's
 * results, so candidates are limited to the test's own file. A file without
 * results of its own (e.g. it failed to import) only falls back to results
 * that belong to none of the requested files: those without or with an
 * unrecognized file name, as with TAP or some JUnit reports. Results of
 * another requested file are never borrowed.
 */
const createCandidateLookup = (
	indexedResults: FileIndexedResult[],
	tests: vscode.TestItem[],
	isSameFile: SameFileCheck,
): ((test: vscode.TestItem) => IndexedResult[]) => {
	const testFiles = [
		...new Set(
			tests.flatMap((test) => (test.uri?.fsPath ? [test.uri.fsPath] : [])),
		),
	];
	const unattributedResults = indexedResults.filter(
		(r) => !testFiles.some((testFile) => isSameFile(r.file, testFile)),
	);
	const byTestFile = new Map<string, IndexedResult[]>();

	return (test) => {
		const testFile = test.uri?.fsPath;
		if (!testFile) return indexedResults;

		let candidates = byTestFile.get(testFile);
		if (!candidates) {
			const ownResults = indexedResults.filter((r) =>
				isSameFile(r.file, testFile),
			);
			candidates = ownResults.length > 0 ? ownResults : unattributedResults;
			byTestFile.set(testFile, candidates);
		}
		return candidates;
	};
};

export function processTestResultsFromParsed(
	results: JestResults,
	tests: vscode.TestItem[],
	run: vscode.TestRun,
): void {
	const indexedResults = results?.testResults?.flatMap((fileResult) =>
		(fileResult.assertionResults ?? []).map((result) => ({
			result,
			file: fileResult.name ?? '',
		})),
	);

	if (!indexedResults) {
		logWarning('No assertion results found in test output');
		tests.forEach((test) => void run.skipped(test));
		return;
	}

	const isSameFile = createSameFileCheck();

	// Files that failed without running any test, e.g. on an import error.
	const fileFailures = results.testResults.filter(
		(fileResult) =>
			fileResult.status === 'failed' &&
			fileResult.message &&
			(fileResult.assertionResults ?? []).length === 0,
	);
	const findFileFailure = (test: vscode.TestItem) => {
		const testFile = test.uri?.fsPath;
		return testFile
			? (fileFailures.find((f) => isSameFile(f.name ?? '', testFile)) ??
					// Not tied to a file, e.g. a failed global setup of Playwright.
					fileFailures.find((f) => !f.name))
			: undefined;
	};

	const getCandidates = createCandidateLookup(
		indexedResults.map((entry, index) => ({ ...entry, index })),
		tests,
		isSameFile,
	);

	tests.reduce((usedIndices, test) => {
		const matches = findPotentialMatchesIn(getCandidates(test), test);

		if (matches.length === 0) {
			// The file failed as a whole (e.g. an import error), so its tests
			// did not run: show why instead of silently skipping them.
			const fileFailure = findFileFailure(test);
			if (fileFailure) {
				run.failed(
					test,
					new vscode.TestMessage(stripAnsi(fileFailure.message)),
				);
			} else {
				reportTestResult(run, test, undefined);
			}
			return usedIndices;
		}

		const isTemplateWithMultiple =
			hasTemplateVariable(test.label) && matches.length > 1;

		if (isTemplateWithMultiple) {
			reportTemplateTestResult(run, test, matches);
			matches.forEach((m) => void usedIndices.add(m.index));
			return usedIndices;
		}

		const bestMatch =
			matches.length === 1
				? matches[0]
				: findBestMatch(matches, test.range?.start.line, usedIndices);

		reportTestResult(run, test, bestMatch?.result);

		if (bestMatch) {
			usedIndices.add(bestMatch.index);
		}

		return usedIndices;
	}, new Set<number>());
}

function processTestResultsFallback(
	output: string,
	tests: vscode.TestItem[],
	run: vscode.TestRun,
): void {
	logWarning('Failed to parse JSON test results, falling back to text parsing');

	const failureIndicators = [
		'FAIL',
		'✗',
		'×',
		'●',
		'FAILED',
		'Error:',
		'AssertionError',
		'expect(',
		'Expected:',
		'Received:',
	];

	const hasFailIndicator = failureIndicators.some((indicator) =>
		output.includes(indicator),
	);

	const passIndicators = ['PASS', '✓', '√', 'passed'];
	const hasPassIndicator = passIndicators.some((indicator) =>
		output.includes(indicator),
	);
	if (hasPassIndicator && !hasFailIndicator) {
		tests.forEach((test) => void run.passed(test));
		return;
	}

	if (hasFailIndicator) {
		const failLines = output
			.split('\n')
			.filter((line) =>
				failureIndicators.some((indicator) => line.includes(indicator)),
			);

		tests.forEach((test) => {
			const testName = test.label;
			const shortName = testName.split(' ').pop() || testName;

			const testFailed = failLines.some(
				(line) => line.includes(testName) || line.includes(shortName),
			);

			if (testFailed) {
				const relevantLines = failLines
					.filter((line) => line.includes(testName) || line.includes(shortName))
					.join('\n');
				run.failed(
					test,
					new vscode.TestMessage(relevantLines || 'Test failed'),
				);
			} else {
				run.errored(
					test,
					new vscode.TestMessage(
						'Could not determine test result. Check Output panel for details.',
					),
				);
			}
		});
		return;
	}

	logWarning(
		`No pass/fail indicators found in output. Output preview: ${output.slice(0, 500)}`,
	);
	tests.forEach(
		(test) =>
			void run.errored(
				test,
				new vscode.TestMessage(
					'Could not parse test results. Run tests from terminal to see full output.',
				),
			),
	);
}
