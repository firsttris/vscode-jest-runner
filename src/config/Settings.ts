import * as vscode from 'vscode';
import { type CodeLensOption, validateCodeLensOptions } from '../util';

/**
 * The file or folder a setting is read for. Every folder of a multi-root
 * workspace may have its own value; undefined means the active editor's file.
 */
type FilePath = string | undefined;

function getConfig<T>(filePath: FilePath, key: string): T | undefined;
function getConfig<T>(filePath: FilePath, key: string, defaultValue: T): T;
function getConfig<T>(
	filePath: FilePath,
	key: string,
	defaultValue?: T,
): T | undefined {
	const scope = filePath === undefined ? undefined : vscode.Uri.file(filePath);
	return vscode.workspace
		.getConfiguration(undefined, scope)
		.get(key, defaultValue);
}

/**
 * A run options setting, or null when it is not an array (the settings
 * editor already marks values of the wrong type).
 */
const getRunOptions = (filePath: FilePath, key: string): string[] | null => {
	const options = getConfig<unknown>(filePath, key);
	return Array.isArray(options) ? options : null;
};

// === Jest Settings ===

export const getJestCommand = (filePath: FilePath): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.jestCommand');

export const getJestConfigPath = (
	filePath: FilePath,
): string | Record<string, string> | undefined =>
	getConfig<string | Record<string, string>>(filePath, 'jestrunner.configPath');

export const getJestRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.runOptions');

export const getJestDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.debugOptions', {});

// === Vitest Settings ===

export const getVitestCommand = (filePath: FilePath): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.vitestCommand');

export const getVitestConfigPath = (
	filePath: FilePath,
): string | Record<string, string> | undefined =>
	getConfig<string | Record<string, string>>(
		filePath,
		'jestrunner.vitestConfigPath',
	);

export const getVitestRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.vitestRunOptions');

export const getVitestDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.vitestDebugOptions', {});

// === Node Test Settings ===

export const getNodeTestCommand = (filePath: FilePath): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.nodeTestCommand');

export const getNodeTestRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.nodeTestRunOptions');

export const getNodeTestDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.nodeTestDebugOptions', {});

// === Bun Settings ===

export const getBunRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.bunRunOptions');

export const getBunDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.bunDebugOptions', {});

// === Deno Settings ===

export const getDenoRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.denoRunOptions');

export const getDenoDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.denoDebugOptions', {});

// === Playwright Settings ===

export const getPlaywrightCommand = (filePath: FilePath): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.playwrightCommand');

export const getPlaywrightConfigPath = (
	filePath: FilePath,
): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.playwrightConfigPath');

export const isPlaywrightDisabled = (filePath: FilePath): boolean =>
	getConfig<boolean>(filePath, 'jestrunner.disablePlaywright', false);

export const getPlaywrightRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.playwrightRunOptions');

export const getPlaywrightDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.playwrightDebugOptions', {});

// === Rstest Settings ===

export const getRstestCommand = (filePath: FilePath): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.rstestCommand');

export const getRstestRunOptions = (filePath: FilePath): string[] | null =>
	getRunOptions(filePath, 'jestrunner.rstestRunOptions');

export const getRstestDebugOptions = (
	filePath: FilePath,
): Partial<vscode.DebugConfiguration> =>
	getConfig(filePath, 'jestrunner.rstestDebugOptions', {});

// === Window Settings ===

export const isPreserveEditorFocus = (): boolean =>
	getConfig(undefined, 'jestrunner.preserveEditorFocus', false);

// === General Settings ===

export const getProjectPath = (filePath: FilePath): string | undefined =>
	getConfig<string>(filePath, 'jestrunner.projectPath');

/** Directories to search for tests; empty when not configured. */
export const getTestSearchDirectories = (filePath: FilePath): string[] => {
	const directories = getConfig<unknown>(
		filePath,
		'jestrunner.testSearchDirectories',
	);
	return Array.isArray(directories)
		? directories.filter((dir) => typeof dir === 'string' && dir !== '')
		: [];
};

export const getTestExplorerGrouping = (): 'folder' | 'suite' =>
	getConfig(undefined, 'jestrunner.testExplorerGrouping', 'folder');

export const isChangeDirectoryToWorkspaceRoot = (filePath: FilePath): boolean =>
	getConfig(filePath, 'jestrunner.changeDirectoryToWorkspaceRoot', true);

export const isUseNearestConfig = (filePath: FilePath): boolean | undefined =>
	getConfig<boolean>(filePath, 'jestrunner.useNearestConfig');

export const isESMEnabled = (filePath: FilePath): boolean =>
	getConfig<boolean>(filePath, 'jestrunner.enableESM', false);

// === CodeLens Settings ===

export const isCodeLensEnabled = (filePath: FilePath): boolean =>
	getConfig(filePath, 'jestrunner.enableCodeLens', true);

export const getCodeLensOptions = (filePath: FilePath): CodeLensOption[] => {
	const options = getConfig(filePath, 'jestrunner.codeLens');
	return Array.isArray(options) ? validateCodeLensOptions(options) : [];
};

// === Test Detection Settings ===

export const getDefaultTestPatterns = (
	filePath: FilePath,
): string[] | undefined =>
	getConfig<string[]>(filePath, 'jestrunner.defaultTestPatterns');

export const isFrameworkConfigDisabled = (filePath: FilePath): boolean =>
	getConfig(filePath, 'jestrunner.disableFrameworkConfig', false);
