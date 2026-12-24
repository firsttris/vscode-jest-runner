import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getReporterPaths } from './reporters/reporterPaths';
import type { TestFrameworkName } from './testDetection/frameworkDefinitions';
import { appendUniqueArgs, prependUniqueArgs } from './utils/ArgUtils';
import {
	escapeRegExpForPath,
	isWindows,
	normalizePath,
	toRunnerPath,
} from './utils/PathUtils';
import {
	quote,
	resolveTestNameStringInterpolation,
} from './utils/TestNameUtils';

export type BuildArgsFn = (
	filePath: string,
	testName: string | undefined,
	withQuotes: boolean,
	options: string[],
	configPath: string,
	runOptions: string[] | null,
) => string[];

const prepareTestName = (
	testName: string | undefined,
	withQuotes: boolean,
	exact = false,
): string | undefined => {
	if (!testName) return undefined;

	const resolved = testName.includes('%')
		? resolveTestNameStringInterpolation(testName)
		: testName;
	const pattern = exact ? `^${resolved}$` : resolved;

	return withQuotes ? quote(pattern) : pattern;
};

// Vitest <=4 joins suite and test names with " ", Vitest >=5 with " > ".
const toVitestNamePattern = (testName: string | undefined) =>
	testName?.replace(/ /g, ' (?:> )?');

/**
 * Unquoted test name filter as the framework's adapter would pass it, for
 * callers that assemble their own argv (e.g. batched multi-file runs).
 */
export const buildTestNameFilter = (
	framework: TestFrameworkName,
	testName: string | undefined,
): string | undefined => {
	switch (framework) {
		case 'vitest':
			return prepareTestName(toVitestNamePattern(testName), false, true);
		case 'playwright':
			return prepareTestName(testName, false);
		default:
			return prepareTestName(testName, false, true);
	}
};

/**
 * Splits off `--` and what follows it: arguments for the test script, which
 * have to come after the test files.
 */
export const splitScriptArgs = (
	options: string[],
): { options: string[]; scriptArgs: string[] } => {
	const index = options.indexOf('--');
	return index === -1
		? { options, scriptArgs: [] }
		: { options: options.slice(0, index), scriptArgs: options.slice(index) };
};

const isVitestWatchOption = (option: string): boolean =>
	option === '--watch' || option === '-w' || option.startsWith('--watch=');

const normalizeVitestOptions = (
	options: string[],
	hasWatchMode: boolean,
): string[] =>
	hasWatchMode ? options.filter((option) => option !== 'run') : options;

export const buildJestArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	options,
	configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const args = [q(escapeRegExpForPath(toRunnerPath(filePath)))];

	if (configPath) {
		args.push('-c', q(normalizePath(configPath)));
	}

	const resolved = prepareTestName(testName, withQuotes, true);
	if (resolved) {
		args.push('-t', resolved);
	}

	return appendUniqueArgs(args, options, runOptions);
};

export const buildVitestArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	options,
	configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const hasWatchMode =
		options.some(isVitestWatchOption) ||
		(runOptions?.some(isVitestWatchOption) ?? false);
	const allOptions = appendUniqueArgs(
		normalizeVitestOptions(options, hasWatchMode),
		runOptions ? normalizeVitestOptions(runOptions, hasWatchMode) : null,
	);
	const args = [q(toRunnerPath(resolve(filePath)))];
	const maybeRunArgs = hasWatchMode ? args : prependUniqueArgs(args, ['run']);

	if (configPath) {
		maybeRunArgs.push('--config', q(normalizePath(configPath)));
	}

	const resolved = prepareTestName(
		toVitestNamePattern(testName),
		withQuotes,
		true,
	);
	if (resolved) {
		maybeRunArgs.push('-t', resolved);
	}

	return appendUniqueArgs(maybeRunArgs, allOptions);
};

export const buildNodeTestArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	options,
	_configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const args = ['--test'];
	const withStructuredOutput =
		options.includes('--jtr-structured') || options.includes('--coverage');

	if (withStructuredOutput) {
		const reporters = getReporterPaths();
		const reporterPath = isWindows()
			? pathToFileURL(reporters.node).href
			: reporters.node;

		args.push(
			'--test-reporter',
			quote(reporterPath),
			'--test-reporter-destination',
			'stdout',
		);
	}

	const resolved = prepareTestName(testName, withQuotes, true);
	if (resolved) {
		args.push('--test-name-pattern', resolved);
	}

	const allOptions = appendUniqueArgs(
		options.filter((option) => option !== '--jtr-structured'),
		runOptions,
	);
	const hasCoverage = allOptions.includes('--coverage');
	const withoutCoverage = allOptions.filter(
		(option) => option !== '--coverage',
	);
	const withOptions = appendUniqueArgs(args, withoutCoverage);
	const withCoverage = hasCoverage
		? appendUniqueArgs(withOptions, [
				'--experimental-test-coverage',
				'--test-reporter',
				'tap',
				'--test-reporter-destination',
				'stdout',
				'--test-reporter',
				'lcov',
				'--test-reporter-destination',
				'lcov.info',
			])
		: withOptions;

	return [...withCoverage, q(toRunnerPath(filePath))];
};

export const buildBunArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	options,
	_configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const args = ['test'];
	const hasCoverage = options.includes('--coverage');

	const resolved = prepareTestName(testName, withQuotes, true);
	if (resolved) {
		args.push('-t', resolved);
	}

	const withCoverage = hasCoverage
		? appendUniqueArgs(args, ['--coverage', '--coverage-reporter=lcov'])
		: args;
	const merged = appendUniqueArgs(
		withCoverage,
		options.filter((option) => option !== '--coverage'),
		runOptions,
	);

	return [...merged, q(toRunnerPath(filePath))];
};

/**
 * Deno treats a --filter as a regex only when it is wrapped in slashes,
 * anything else is a plain substring. Its Rust regex engine reads `\<` and
 * `\>` as word boundaries, so those escapes are undone.
 */
export const toDenoRegexFilter = (pattern: string): string =>
	`/${pattern.replace(/\\([<>])/g, '$1')}/`;

export const buildDenoArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	allOptions,
	_configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const { options, scriptArgs } = splitScriptArgs(allOptions);
	const args = ['test', '--allow-all'];

	const resolved = prepareTestName(testName, false, true);
	if (resolved) {
		const filter = toDenoRegexFilter(resolved);
		args.push('--filter', withQuotes ? quote(filter) : filter);
	}
	const base = appendUniqueArgs(args, ['--junit-path=.deno-report.xml']);
	const merged = appendUniqueArgs(
		base,
		options.filter((option) => option !== '--coverage'),
		runOptions,
	);
	const finalArgs = appendUniqueArgs(
		merged,
		options.includes('--coverage') ||
			(runOptions?.includes('--coverage') ?? false)
			? ['--coverage=coverage']
			: null,
	);

	return [...finalArgs, q(toRunnerPath(filePath)), ...scriptArgs];
};

export const buildPlaywrightArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	options,
	_configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const args = ['test'];

	const resolved = prepareTestName(testName, withQuotes);
	if (resolved) {
		args.push('-g', resolved);
	}

	const file = q(toRunnerPath(filePath));
	const [command, ...merged] = appendUniqueArgs(args, options, runOptions);
	// Right after `-u [mode]`, the file would be read as the mode.
	return merged[merged.length - 1] === '-u'
		? [command, file, ...merged]
		: [command, ...merged, file];
};

export const buildRstestArgs: BuildArgsFn = (
	filePath,
	testName,
	withQuotes,
	options,
	configPath,
	runOptions,
) => {
	const q = withQuotes ? quote : (s: string) => s;
	const args: string[] = [];

	if (configPath) {
		args.push('--config', q(normalizePath(configPath)));
	}

	args.push(q(toRunnerPath(filePath)));

	const resolved = prepareTestName(testName, withQuotes, true);
	if (resolved) {
		args.push('-t', resolved);
	}

	return appendUniqueArgs(args, options, runOptions);
};
