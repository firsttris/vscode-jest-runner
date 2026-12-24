import { relative, resolve } from 'node:path';
import { matcher } from 'micromatch';
import { getTestMatchFromJestConfig } from './configParsers/jestParser';
import { getVitestConfig } from './configParsers/vitestParser';
import type { TestPatterns } from './frameworkDefinitions';

const globMatchers = new Map<string, (path: string) => boolean>();

/** Compiling a glob costs far more than matching, and few exist per project. */
export function matchesGlob(path: string, glob: string): boolean {
	let matches = globMatchers.get(glob);
	if (!matches) {
		matches = matcher(glob, { nocase: true });
		globMatchers.set(glob, matches);
	}
	return matches(path);
}

function matchesExcludePatterns(
	filePath: string,
	relativePath: string,
	ignorePatterns?: string[],
	excludePatterns?: string[],
): boolean {
	const absolutePath = filePath.replace(/\\/g, '/');

	if (ignorePatterns && ignorePatterns.length > 0) {
		for (const pattern of ignorePatterns) {
			if (typeof pattern !== 'string' || pattern.length === 0) {
				continue;
			}
			try {
				const normalizedPattern = pattern.replace(/<rootDir>/gi, '');
				const regex = new RegExp(normalizedPattern);
				if (regex.test(absolutePath)) {
					return true;
				}
			} catch {}
		}
	}

	if (excludePatterns && excludePatterns.length > 0) {
		for (const pattern of excludePatterns) {
			if (typeof pattern !== 'string' || pattern.length === 0) {
				continue;
			}
			if (matchesGlob(relativePath, pattern)) {
				return true;
			}
		}
	}

	return false;
}

// Paths are matched relative to baseDir, which is where <rootDir> points,
// so the token is simply removed.
function resolveRootDirToken(pattern: string): string {
	return pattern.replace(/<rootDir>/gi, '').replace(/^\/+/, '');
}

export function fileMatchesPatternsExplicit(
	filePath: string,
	configDir: string,
	patterns: string[],
	isRegex: boolean,
	rootDir: string | undefined,
	ignorePatterns?: string[],
	excludePatterns?: string[],
	roots?: string[],
): boolean {
	const baseDir = rootDir ? resolve(configDir, rootDir) : configDir;
	const relativePath = relative(baseDir, filePath).replace(/\\/g, '/');
	const pathToMatch = isRegex ? filePath.replace(/\\/g, '/') : relativePath;

	if (
		matchesExcludePatterns(
			filePath,
			relativePath,
			ignorePatterns,
			excludePatterns,
		)
	) {
		return false;
	}

	if (roots && roots.length > 0) {
		const absolutePath = resolve(filePath).replace(/\\/g, '/');
		const isInRoots = roots.some((root) => {
			const resolvedRoot = resolve(baseDir, resolveRootDirToken(root))
				.replace(/\\/g, '/')
				.replace(/\/+$/, '');
			return (
				absolutePath === resolvedRoot ||
				absolutePath.startsWith(`${resolvedRoot}/`)
			);
		});
		if (!isInRoots) {
			return false;
		}
	}

	for (const pattern of patterns) {
		if (typeof pattern !== 'string' || pattern.length === 0) {
			continue;
		}

		if (isRegex) {
			try {
				const regex = new RegExp(pattern);
				if (regex.test(pathToMatch)) {
					return true;
				}
			} catch {}
		} else {
			const normalizedPattern = resolveRootDirToken(pattern);
			if (matchesGlob(pathToMatch, normalizedPattern)) {
				return true;
			}
		}
	}

	return false;
}

function checkConfigMatches(
	filePath: string,
	directoryPath: string,
	configs: TestPatterns[] | undefined,
	framework: 'jest' | 'vitest',
): boolean {
	if (!configs || configs.length === 0) return false;

	return configs.some((config) => {
		if (!config.patterns || config.patterns.length === 0) return false;

		return fileMatchesPatternsExplicit(
			filePath,
			directoryPath,
			config.patterns,
			framework === 'jest' ? (config.isRegex ?? false) : false,
			config.rootDir,
			framework === 'jest' ? config.ignorePatterns : undefined,
			framework === 'vitest' ? config.excludePatterns : undefined,
			config.roots,
		);
	});
}

export function detectFrameworkByPatternMatch(
	directoryPath: string,
	filePath: string,
	jestConfigPath: string,
	vitestConfigPath: string,
): 'jest' | 'vitest' | undefined {
	const jestConfigs = getTestMatchFromJestConfig(jestConfigPath);
	const vitestConfigs = getVitestConfig(vitestConfigPath);

	const jestHasExplicitPatterns = jestConfigs && jestConfigs.length > 0;
	const vitestHasExplicitPatterns = vitestConfigs && vitestConfigs.length > 0;

	const jestMatches = checkConfigMatches(
		filePath,
		directoryPath,
		jestConfigs,
		'jest',
	);
	const vitestMatches = checkConfigMatches(
		filePath,
		directoryPath,
		vitestConfigs,
		'vitest',
	);

	if (jestHasExplicitPatterns && vitestHasExplicitPatterns) {
		if (jestMatches && !vitestMatches) return 'jest';
		if (vitestMatches && !jestMatches) return 'vitest';
		return undefined;
	}

	if (jestHasExplicitPatterns) {
		if (jestMatches) return 'jest';
		return 'vitest';
	}

	if (vitestHasExplicitPatterns) {
		if (vitestMatches) return 'vitest';
		return 'jest';
	}

	return undefined;
}
