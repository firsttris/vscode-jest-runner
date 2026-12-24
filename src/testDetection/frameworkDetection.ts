import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { isPlaywrightDisabled } from '../config/Settings';
import { logDebug, logError } from '../utils/Logger';
import { normalizePath } from '../utils/PathUtils';
import {
	binaryExists,
	getConfigPath,
	resolveAndValidateCustomConfig,
} from './configParsing';
import {
	type FrameworkResult,
	type TestFrameworkName,
	testFrameworks,
} from './frameworkDefinitions';
import { detectFrameworkByPatternMatch } from './patternMatching';

const moduleImport = (moduleName: string): RegExp =>
	new RegExp(
		`from\\s+['"]${moduleName}['"]|require\\s*\\(\\s*['"]${moduleName}['"]\\s*\\)`,
	);

const IMPORT_PATTERNS: ReadonlyArray<[TestFrameworkName, RegExp]> = [
	['node-test', moduleImport('node:test')],
	['bun', moduleImport('bun:test')],
	[
		'deno',
		/Deno\.test|from\s+['"](?:jsr:@std\/expect|@std\/assert|jsr:@std\/assert)['"]|from\s+['"]https:\/\/deno\.land\//,
	],
	['playwright', moduleImport('@playwright/test')],
	['rstest', moduleImport('(?:@rstest/core|rstest)')],
];

const NO_FRAMEWORKS: ReadonlySet<string> = new Set();

/**
 * Frameworks whose test module `filePath` imports. The file is read once
 * for all of them and cached until it changes (see DetectionWatcher).
 */
function getImportedFrameworks(filePath: string): ReadonlySet<string> {
	const cached = cacheManager.getImportedFrameworks(filePath);
	if (cached) {
		return cached;
	}

	try {
		if (!existsSync(filePath)) {
			return NO_FRAMEWORKS;
		}

		const content = readFileSync(filePath, 'utf-8');
		const frameworks = new Set(
			IMPORT_PATTERNS.filter(([, pattern]) => pattern.test(content)).map(
				([framework]) => framework,
			),
		);
		cacheManager.setImportedFrameworks(filePath, frameworks);
		return frameworks;
	} catch (error) {
		logError(`Error checking the test imports of ${filePath}`, error);
		return NO_FRAMEWORKS;
	}
}

function hasFrameworkImport(
	filePath: string,
	framework: TestFrameworkName,
): boolean {
	const cached = cacheManager.getFileFramework(filePath);
	if (cached !== undefined) {
		return cached?.framework === framework;
	}
	return getImportedFrameworks(filePath).has(framework);
}

export const isNodeTestFile = (filePath: string): boolean =>
	hasFrameworkImport(filePath, 'node-test');

export const isBunTestFile = (filePath: string): boolean =>
	hasFrameworkImport(filePath, 'bun');

export const isDenoTestFile = (filePath: string): boolean =>
	hasFrameworkImport(filePath, 'deno');

export const isPlaywrightTestFile = (filePath: string): boolean =>
	hasFrameworkImport(filePath, 'playwright');

export const isRstestTestFile = (filePath: string): boolean =>
	hasFrameworkImport(filePath, 'rstest');

interface PackageJson {
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	[key: string]: unknown;
}

function hasFrameworkDependency(
	packageJson: PackageJson,
	frameworkName: TestFrameworkName,
): boolean {
	const sources = [
		packageJson.dependencies,
		packageJson.devDependencies,
		packageJson.peerDependencies,
	];

	if (frameworkName === 'rstest') {
		return (
			sources.some((deps) => deps?.['@rstest/core'] || deps?.rstest) ||
			!!packageJson.rstest
		);
	}

	return (
		sources.some((deps) => deps?.[frameworkName]) ||
		!!packageJson[frameworkName]
	);
}

export function isFrameworkUsedIn(
	directoryPath: string,
	frameworkName: TestFrameworkName,
): boolean {
	const cached = cacheManager.getFramework(directoryPath, frameworkName);

	if (cached !== undefined) {
		return cached;
	}

	const setCache = (value: boolean) => {
		cacheManager.setFramework(directoryPath, frameworkName, value);
	};

	try {
		const framework = testFrameworks.find((f) => f.name === frameworkName);
		if (!framework) {
			return false;
		}

		if (binaryExists(directoryPath, framework.binaryName)) {
			setCache(true);
			return true;
		}

		if (getConfigPath(directoryPath, frameworkName)) {
			setCache(true);
			return true;
		}

		const packageJsonPath = join(directoryPath, 'package.json');
		if (existsSync(packageJsonPath)) {
			try {
				const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));

				if (hasFrameworkDependency(packageJson, frameworkName)) {
					setCache(true);
					return true;
				}
			} catch (error) {
				logError(`Error parsing package.json for ${frameworkName}`, error);
			}
		}

		setCache(false);
		return false;
	} catch (error) {
		logError(`Error checking for ${frameworkName}`, error);
		return false;
	}
}

/** The framework whose test module `filePath` imports. */
export function getImportedFramework(
	filePath: string,
): TestFrameworkName | undefined {
	return IMPORT_PATTERNS.map(([framework]) => framework).find((framework) =>
		hasFrameworkImport(filePath, framework),
	);
}

interface DirectoryFramework {
	/** Jest when the directory has both a Jest and a Vitest config. */
	framework?: TestFrameworkName;
	jestConfigPath?: string;
	vitestConfigPath?: string;
}

/** What `directoryPath` itself says, without looking at a test file. */
export const getDirectoryFramework = (
	directoryPath: string,
): DirectoryFramework =>
	cacheManager.getDirectoryLookup(`framework:${directoryPath}`, () => {
		const jestConfigPath = getConfigPath(directoryPath, 'jest');
		const vitestConfigPath = getConfigPath(directoryPath, 'vitest');
		return {
			framework: findDirectoryFramework(
				directoryPath,
				jestConfigPath,
				vitestConfigPath,
			),
			jestConfigPath,
			vitestConfigPath,
		};
	});

function findDirectoryFramework(
	directoryPath: string,
	jestConfigPath: string | undefined,
	vitestConfigPath: string | undefined,
): TestFrameworkName | undefined {
	if (jestConfigPath) {
		return 'jest';
	}
	if (vitestConfigPath) {
		return 'vitest';
	}
	if (getConfigPath(directoryPath, 'rstest')) {
		return 'rstest';
	}

	const packageJsonPath = join(directoryPath, 'package.json');
	if (existsSync(packageJsonPath)) {
		try {
			const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));

			for (const framework of testFrameworks) {
				if (
					hasFrameworkDependency(
						packageJson,
						framework.name as TestFrameworkName,
					)
				) {
					return framework.name as TestFrameworkName;
				}
			}
		} catch (error) {
			logError('Error parsing package.json', error);
		}
	}

	for (const framework of testFrameworks) {
		if (binaryExists(directoryPath, framework.binaryName)) {
			return framework.name as TestFrameworkName;
		}
	}

	return undefined;
}

export function detectTestFramework(
	directoryPath: string,
	filePath?: string,
): TestFrameworkName | undefined {
	const importedFramework = filePath && getImportedFramework(filePath);
	if (importedFramework) {
		return importedFramework;
	}

	const { framework, jestConfigPath, vitestConfigPath } =
		getDirectoryFramework(directoryPath);

	// Without a pattern that decides, Jest wins over Vitest.
	return (
		(jestConfigPath &&
			vitestConfigPath &&
			filePath &&
			detectFrameworkByPatternMatch(
				directoryPath,
				filePath,
				jestConfigPath,
				vitestConfigPath,
			)) ||
		framework
	);
}

export const getParentDirectories = (
	startDir: string,
	rootPath: string,
): string[] => {
	if (!normalizePath(startDir).startsWith(normalizePath(rootPath))) return [];
	const parentDir = dirname(startDir);
	return parentDir === startDir
		? [startDir]
		: [startDir, ...getParentDirectories(parentDir, rootPath)];
};

const resolveCustomConfigs = (
	filePath: string,
	rootPath: string,
): FrameworkResult | undefined => {
	const customJestConfig = resolveAndValidateCustomConfig(
		'jestrunner.configPath',
		filePath,
	);
	const customVitestConfig = resolveAndValidateCustomConfig(
		'jestrunner.vitestConfigPath',
		filePath,
	);

	if (customJestConfig && customVitestConfig) {
		const framework =
			detectFrameworkByPatternMatch(
				rootPath,
				filePath,
				customJestConfig,
				customVitestConfig,
			) ?? 'jest';
		return { directory: rootPath, framework };
	}
	if (customJestConfig) {
		return { directory: rootPath, framework: 'jest' };
	}
	if (customVitestConfig) {
		return { directory: rootPath, framework: 'vitest' };
	}
	return undefined;
};

/** The framework of the nearest parent directory that uses one. */
const findFrameworkInParentDirs = (
	filePath: string,
	rootPath: string,
): FrameworkResult | undefined => {
	for (const directory of getParentDirectories(dirname(filePath), rootPath)) {
		const framework = detectTestFramework(directory, filePath);
		if (framework) {
			return { directory, framework };
		}
	}
	return undefined;
};

const findNearestFrameworkDirectory = (
	filePath: string,
	rootPath: string,
	framework: TestFrameworkName,
): string | undefined => {
	const dirs = getParentDirectories(dirname(filePath), rootPath);
	return dirs.find((dir) => isFrameworkUsedIn(dir, framework));
};

const DEPENDENCY_DETECTION_ORDER: readonly TestFrameworkName[] = [
	'vitest',
	'jest',
	'bun',
	'deno',
	'playwright',
	'rstest',
];

const detectFrameworkByDependency = (
	rootPath: string,
): FrameworkResult | undefined => {
	const framework = DEPENDENCY_DETECTION_ORDER.find((name) =>
		isFrameworkUsedIn(rootPath, name),
	);
	return framework ? { directory: rootPath, framework } : undefined;
};

const withoutDisabledPlaywright = (
	filePath: string,
	result: FrameworkResult | undefined,
): FrameworkResult | undefined =>
	result?.framework === 'playwright' && isPlaywrightDisabled(filePath)
		? undefined
		: result;

export const isDirectory = (path: string): boolean => {
	try {
		return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
	} catch {
		return false;
	}
};

/**
 * The framework that runs `folderPath`: its own or that of the nearest parent
 * directory. Neither imports nor test patterns say anything about a folder.
 */
const findFolderFramework = (
	folderPath: string,
	rootPath: string,
): FrameworkResult | undefined => {
	for (const directory of getParentDirectories(folderPath, rootPath)) {
		const framework = detectTestFramework(directory);
		if (framework) {
			return { directory, framework };
		}
	}
	return undefined;
};

/** Accepts a folder too, for runs of everything below it. */
export function findTestFrameworkDirectory(
	filePath: string,
): FrameworkResult | undefined {
	// testFileCache stores this function's result for each test file.
	const cached = cacheManager.getFileFramework(filePath);
	if (cached) {
		return cached as FrameworkResult;
	}

	const workspaceFolder = vscode.workspace.getWorkspaceFolder(
		vscode.Uri.file(filePath),
	);
	if (!workspaceFolder) return undefined;

	const rootPath = workspaceFolder.uri.fsPath;

	if (isDirectory(filePath)) {
		return withoutDisabledPlaywright(
			filePath,
			resolveCustomConfigs(filePath, rootPath) ??
				findFolderFramework(filePath, rootPath) ??
				detectFrameworkByDependency(rootPath),
		);
	}

	const isNodeTest = isNodeTestFile(filePath);
	if (isNodeTest) {
		logDebug(`Detected node:test for ${filePath}`);
		return { directory: dirname(filePath), framework: 'node-test' };
	}

	const isBun = isBunTestFile(filePath);
	if (isBun) {
		return { directory: dirname(filePath), framework: 'bun' };
	}

	const isDeno = isDenoTestFile(filePath);
	if (isDeno) {
		return { directory: dirname(filePath), framework: 'deno' };
	}

	const isPlaywright = isPlaywrightTestFile(filePath);
	if (isPlaywright) {
		if (isPlaywrightDisabled(filePath)) return undefined;
		return { directory: dirname(filePath), framework: 'playwright' };
	}

	const isRstest = isRstestTestFile(filePath);
	if (isRstest) {
		const nearestRstestDirectory = findNearestFrameworkDirectory(
			filePath,
			rootPath,
			'rstest',
		);

		return {
			directory: nearestRstestDirectory ?? dirname(filePath),
			framework: 'rstest',
		};
	}

	return withoutDisabledPlaywright(
		filePath,
		resolveCustomConfigs(filePath, rootPath) ??
			findFrameworkInParentDirs(filePath, rootPath) ??
			detectFrameworkByDependency(rootPath),
	);
}
