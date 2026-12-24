import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { isFrameworkConfigDisabled } from '../config/Settings';
import { logDebug } from '../utils/Logger';
import { getCypressSpecPattern } from './configParsers/cypressParser';
import { getDenoConfig } from './configParsers/denoParser';
import { getTestMatchFromJestConfig } from './configParsers/jestParser';
import {
	getPlaywrightConfig,
	getPlaywrightTestDir,
} from './configParsers/playwrightParser';
import { getRstestConfig } from './configParsers/rstestParser';
import { getVitestConfig } from './configParsers/vitestParser';
import {
	getConfigPath,
	getDefaultTestPatterns,
	resolveAndValidateCustomConfig,
} from './configParsing';
import {
	allTestFrameworks,
	type TestFrameworkName,
	type TestPatternResult,
	type TestPatterns,
	testFrameworks,
} from './frameworkDefinitions';
import {
	detectTestFramework,
	findTestFrameworkDirectory,
	getDirectoryFramework,
	getImportedFramework,
	getParentDirectories,
} from './frameworkDetection';
import {
	detectFrameworkByPatternMatch,
	fileMatchesPatternsExplicit,
	matchesGlob,
} from './patternMatching';

const createDefaultResult = (configDir: string): TestPatternResult => ({
	patterns: getDefaultTestPatterns(configDir),
	configDir,
	isRegex: false,
});

export function hasConflictingTestFramework(
	filePath: string,
	currentFramework: TestFrameworkName,
): boolean {
	const workspaceFolder = vscode.workspace.getWorkspaceFolder(
		vscode.Uri.file(filePath),
	);
	if (!workspaceFolder) return false;

	const rootPath = workspaceFolder.uri.fsPath;
	const dirs = getParentDirectories(dirname(filePath), rootPath);

	for (const dir of dirs) {
		for (const framework of allTestFrameworks) {
			if (framework.name === currentFramework) continue;
			const configPath = getConfigPath(
				dir,
				framework.name as TestFrameworkName,
			);
			if (!configPath) continue;

			if (framework.name === 'playwright') {
				// If a Playwright config exists but cannot be statically parsed
				// (for example config factory wrappers), fall back to Playwright's
				// default test directory to avoid classifying those files as Jest.
				const testDir = getPlaywrightTestDir(configPath) ?? 'tests';
				if (testDir) {
					const testDirPath = resolve(dir, testDir);
					const relativePath = relative(testDirPath, filePath).replace(
						/\\/g,
						'/',
					);
					if (!relativePath.startsWith('../')) {
						return true;
					}
				}
			} else if (framework.name === 'cypress') {
				const specPatterns = getCypressSpecPattern(configPath);
				if (specPatterns) {
					for (const pattern of specPatterns) {
						const relativePath = relative(dir, filePath).replace(/\\/g, '/');
						if (matchesGlob(relativePath, pattern)) {
							return true;
						}
					}
				}
			}
		}
	}
	return false;
}

const resolveJestResult = (
	results: TestPatterns[] | undefined,
	configPath: string,
	defaultConfigDir: string,
): TestPatternResult[] => {
	if (!results || results.length === 0) {
		return [createDefaultResult(defaultConfigDir)];
	}

	return results.map((result) => {
		const configDir = result.rootDir
			? resolve(dirname(configPath), result.rootDir)
			: defaultConfigDir;

		return {
			patterns:
				result.patterns && result.patterns.length > 0
					? result.patterns
					: getDefaultTestPatterns(defaultConfigDir),
			configDir,
			isRegex: result.isRegex ?? false,
			roots: result.roots,
			ignorePatterns: result.ignorePatterns,
			excludePatterns: undefined,
		};
	});
};

const resolveVitestResult = (
	results: TestPatterns[] | undefined,
	configPath: string,
	defaultConfigDir: string,
): TestPatternResult[] => {
	if (!results || results.length === 0) {
		return [createDefaultResult(defaultConfigDir)];
	}

	return results.map((result) => {
		const configDir = result.rootDir
			? resolve(dirname(configPath), result.rootDir)
			: result.dir
				? resolve(defaultConfigDir, result.dir)
				: defaultConfigDir;

		return {
			patterns:
				result.patterns && result.patterns.length > 0
					? result.patterns
					: getDefaultTestPatterns(defaultConfigDir),
			configDir,
			isRegex: false,
			excludePatterns: result.excludePatterns,
			roots: undefined,
			ignorePatterns: undefined,
		};
	});
};

const resolveRstestResult = (
	results: TestPatterns[] | undefined,
	configPath: string,
	defaultConfigDir: string,
): TestPatternResult[] => {
	if (!results || results.length === 0) {
		return [createDefaultResult(defaultConfigDir)];
	}

	return results.map((result) => {
		const configDir = result.rootDir
			? resolve(dirname(configPath), result.rootDir)
			: defaultConfigDir;

		return {
			patterns:
				result.patterns && result.patterns.length > 0
					? result.patterns
					: getDefaultTestPatterns(defaultConfigDir),
			configDir,
			isRegex: false,
			excludePatterns: result.excludePatterns,
			roots: undefined,
			ignorePatterns: undefined,
		};
	});
};

const resolveDualConfigPatterns = (
	rootPath: string,
	filePath: string,
	jestConfigPath: string,
	vitestConfigPath: string,
): TestPatternResult[] => {
	const frameworkByPattern = detectFrameworkByPatternMatch(
		rootPath,
		filePath,
		jestConfigPath,
		vitestConfigPath,
	);

	if (frameworkByPattern === 'vitest') {
		return resolveVitestResult(
			getVitestConfig(vitestConfigPath),
			vitestConfigPath,
			rootPath,
		);
	}

	if (frameworkByPattern === 'jest') {
		return resolveJestResult(
			getTestMatchFromJestConfig(jestConfigPath),
			jestConfigPath,
			rootPath,
		);
	}

	const jestResults = resolveJestResult(
		getTestMatchFromJestConfig(jestConfigPath),
		jestConfigPath,
		rootPath,
	);
	const vitestResults = resolveVitestResult(
		getVitestConfig(vitestConfigPath),
		vitestConfigPath,
		rootPath,
	);

	return [...jestResults, ...vitestResults];
};

const findFirstValidConfig = <T>(
	configPaths: string[],
	getConfig: (configPath: string) => T | undefined,
): { configPath: string; config: T } | undefined => {
	if (configPaths.length === 0) return undefined;

	const [configPath, ...rest] = configPaths;
	if (!existsSync(configPath)) return findFirstValidConfig(rest, getConfig);

	const config = getConfig(configPath);
	return config
		? { configPath, config }
		: findFirstValidConfig(rest, getConfig);
};

const configFilesOf = (framework: TestFrameworkName): string[] =>
	testFrameworks.find((f) => f.name === framework)?.configFiles ?? [];

const findJestConfigInDir = (dir: string): TestPatternResult[] => {
	const configPaths = [...configFilesOf('jest'), 'package.json'].map((f) =>
		join(dir, f),
	);

	const found = findFirstValidConfig(configPaths, getTestMatchFromJestConfig);
	if (!found) return [createDefaultResult(dir)];

	return resolveJestResult(found.config, found.configPath, dir);
};

const findVitestConfigInDir = (dir: string): TestPatternResult[] => {
	const configPaths = configFilesOf('vitest').map((f) => join(dir, f));

	const found = findFirstValidConfig(configPaths, getVitestConfig);
	if (!found) return [createDefaultResult(dir)];

	return resolveVitestResult(found.config, found.configPath, dir);
};

const findDenoConfigInDir = (dir: string): TestPatternResult[] => {
	const configPaths = configFilesOf('deno').map((f) => join(dir, f));

	const found = findFirstValidConfig(configPaths, getDenoConfig);
	if (!found) return [createDefaultResult(dir)];

	return [
		{
			patterns:
				found.config.patterns.length > 0
					? found.config.patterns
					: getDefaultTestPatterns(dir),
			configDir: dir,
			isRegex: false,
			excludePatterns: found.config.excludePatterns,
		},
	];
};

const findPlaywrightConfigInDir = (dir: string): TestPatternResult[] => {
	const customConfigPath = resolveAndValidateCustomConfig(
		'jestrunner.playwrightConfigPath',
		join(dir, 'dummy'),
	);

	const configPaths = customConfigPath
		? [customConfigPath]
		: configFilesOf('playwright').map((f) => join(dir, f));

	const found = findFirstValidConfig(configPaths, getPlaywrightConfig);
	if (!found?.config || found.config.length === 0)
		return [createDefaultResult(dir)];

	return found.config.map((config) => ({
		patterns:
			config.patterns.length > 0
				? config.patterns
				: getDefaultTestPatterns(dir),
		configDir: dir,
		isRegex: config.isRegex ?? false,
		ignorePatterns: config.ignorePatterns,
		excludePatterns: config.excludePatterns,
	}));
};

const findRstestConfigInDir = (dir: string): TestPatternResult[] => {
	const configPaths = configFilesOf('rstest').map((f) => join(dir, f));

	const found = findFirstValidConfig(configPaths, getRstestConfig);
	if (!found) return [createDefaultResult(dir)];

	return resolveRstestResult(found.config, found.configPath, dir);
};

/** Finds the patterns of each framework in a directory that configures it. */
const CONFIG_FINDERS: Partial<
	Record<TestFrameworkName, (dir: string) => TestPatternResult[]>
> = {
	jest: findJestConfigInDir,
	vitest: findVitestConfigInDir,
	deno: findDenoConfigInDir,
	playwright: findPlaywrightConfigInDir,
	rstest: findRstestConfigInDir,
};

const getConfigPatterns = (
	framework: TestFrameworkName,
	dir: string,
): TestPatternResult[] | undefined =>
	cacheManager.getDirectoryLookup(`patterns:${framework}:${dir}`, () =>
		CONFIG_FINDERS[framework]?.(dir),
	);

type PatternsByFramework = Partial<
	Record<TestFrameworkName, TestPatternResult[]>
>;

/** The patterns the files directly in a directory may have to match. */
interface DirectoryPatterns {
	/** For a file that imports the test module of the framework. */
	imported: PatternsByFramework;
	/** For the others, from the nearest directory that uses a framework. */
	inherited: PatternsByFramework;
	inheritedFrom?: string;
	/** All of the above. */
	all: TestPatternResult[];
}

const findDirectoryPatterns = (
	directory: string,
	rootPath: string,
): DirectoryPatterns => {
	const dirs = getParentDirectories(directory, rootPath);
	const defaults = [createDefaultResult(rootPath)];

	// Their config may live further up than the file that imports them.
	const nearestPatterns = (framework: TestFrameworkName) => {
		const dir = dirs.find((d) => getConfigPath(d, framework)) ?? dirs[0];
		return (dir && getConfigPatterns(framework, dir)) || defaults;
	};
	const imported: PatternsByFramework = {
		'node-test': defaults,
		bun: defaults,
		deno: nearestPatterns('deno'),
		playwright: nearestPatterns('playwright'),
		rstest: nearestPatterns('rstest'),
	};

	const inheritedFrom = dirs.find((dir) => {
		const { framework } = getDirectoryFramework(dir);
		return framework && CONFIG_FINDERS[framework];
	});
	const inherited: PatternsByFramework = {};
	if (inheritedFrom) {
		const { framework, jestConfigPath, vitestConfigPath } =
			getDirectoryFramework(inheritedFrom);
		const candidates: (TestFrameworkName | undefined)[] =
			jestConfigPath && vitestConfigPath ? ['jest', 'vitest'] : [framework];
		for (const candidate of candidates) {
			if (candidate) {
				inherited[candidate] = getConfigPatterns(candidate, inheritedFrom);
			}
		}
	}

	return {
		imported,
		inherited,
		inheritedFrom,
		all: [
			...new Set([
				...defaults,
				...Object.values(imported).flat(),
				...Object.values(inherited).flat(),
			]),
		],
	};
};

const detectPatternsInParentDirs = (
	filePath: string,
	rootPath: string,
): TestPatternResult[] => {
	const directory = dirname(filePath);
	const { imported, inherited, inheritedFrom, all } =
		cacheManager.getDirectoryLookup(
			`all-patterns:${rootPath}:${directory}`,
			() => findDirectoryPatterns(directory, rootPath),
		);

	// Most files of a project are no tests, whatever they import, so their
	// content is not read.
	if (!all.some((patterns) => matchesPatterns(filePath, patterns))) return [];

	const importedFramework = getImportedFramework(filePath);
	if (importedFramework) return imported[importedFramework] ?? [];

	const framework =
		inheritedFrom && detectTestFramework(inheritedFrom, filePath);
	return (framework && inherited[framework]) || [createDefaultResult(rootPath)];
};

const matchesPatterns = (
	filePath: string,
	result: TestPatternResult,
): boolean =>
	fileMatchesPatternsExplicit(
		filePath,
		result.configDir,
		result.patterns,
		result.isRegex,
		undefined,
		result.ignorePatterns,
		result.excludePatterns,
		result.roots,
	);

/** Empty when the file matches none of the patterns that may apply. */
function getTestFilePatternsForFile(filePath: string): TestPatternResult[] {
	const workspaceFolder = vscode.workspace.getWorkspaceFolder(
		vscode.Uri.file(filePath),
	);
	if (!workspaceFolder) {
		return [createDefaultResult(dirname(filePath))];
	}

	if (isFrameworkConfigDisabled(filePath)) {
		logDebug('Framework config disabled via setting, using default patterns');
		return [createDefaultResult(workspaceFolder.uri.fsPath)];
	}

	const rootPath = workspaceFolder.uri.fsPath;
	const jestConfigPath = resolveAndValidateCustomConfig(
		'jestrunner.configPath',
		filePath,
	);
	const vitestConfigPath = resolveAndValidateCustomConfig(
		'jestrunner.vitestConfigPath',
		filePath,
	);

	if (jestConfigPath && vitestConfigPath) {
		return resolveDualConfigPatterns(
			rootPath,
			filePath,
			jestConfigPath,
			vitestConfigPath,
		);
	}

	if (jestConfigPath) {
		logDebug(`Using Jest config for pattern detection: ${jestConfigPath}`);
		return cacheManager.getDirectoryLookup(
			`custom:${rootPath}:${jestConfigPath}`,
			() =>
				resolveJestResult(
					getTestMatchFromJestConfig(jestConfigPath),
					jestConfigPath,
					rootPath,
				),
		);
	}

	if (vitestConfigPath) {
		logDebug(`Using Vitest config for pattern detection: ${vitestConfigPath}`);
		return cacheManager.getDirectoryLookup(
			`custom:${rootPath}:${vitestConfigPath}`,
			() =>
				resolveVitestResult(
					getVitestConfig(vitestConfigPath),
					vitestConfigPath,
					rootPath,
				),
		);
	}

	const playwrightConfigPath = resolveAndValidateCustomConfig(
		'jestrunner.playwrightConfigPath',
		filePath,
	);
	if (playwrightConfigPath) {
		logDebug(
			`Using Playwright config for pattern detection: ${playwrightConfigPath}`,
		);
		const configs = getPlaywrightConfig(playwrightConfigPath);
		if (configs && configs.length > 0) {
			return configs.map((config) => ({
				patterns:
					config.patterns.length > 0
						? config.patterns
						: getDefaultTestPatterns(rootPath),
				configDir: rootPath,
				isRegex: config.isRegex ?? false,
				ignorePatterns: config.ignorePatterns,
				excludePatterns: config.excludePatterns,
			}));
		}
	}

	return detectPatternsInParentDirs(filePath, rootPath);
}

export function matchesTestFilePattern(filePath: string): boolean {
	return getTestFilePatternsForFile(filePath).some((result) => {
		const matches = matchesPatterns(filePath, result);
		logDebug(`File ${filePath} matches pattern ${result.patterns}: ${matches}`);
		return matches;
	});
}

export function getTestFrameworkForFile(
	filePath: string,
): TestFrameworkName | undefined {
	const result = findTestFrameworkDirectory(filePath);
	return result?.framework;
}
