import { dirname, resolve } from 'node:path';
import * as vscode from 'vscode';
import { findConfigPath, resolveConfigPath } from './ConfigResolver';
import * as Settings from './config/Settings';
import { getDebugConfiguration } from './debug/DebugConfigurationProvider';
import { getFramework } from './frameworks';
import type { TestFrameworkName } from './testDetection/frameworkDefinitions';
import {
	findTestFrameworkDirectory,
	isDirectory,
} from './testDetection/frameworkDetection';
import { getTestFrameworkForFile } from './testDetection/testFileDetection';
import type { CodeLensOption } from './util';
import { normalizePath } from './utils/PathUtils';
import {
	packageRunner,
	resolveBinaryPath,
	resolveConfigPath as resolveConfigPathInTree,
} from './utils/ResolverUtils';
import { quote } from './utils/TestNameUtils';
import { resolveVariables } from './utils/VariableUtils';

const PROJECT_DIRECTORY_FRAMEWORKS: ReadonlySet<TestFrameworkName> = new Set([
	'jest',
	'vitest',
	'rstest',
]);

const VM_MODULES_FLAG = '--experimental-vm-modules';

export class TestRunnerConfig {
	public getJestCommand(filePath?: string): string {
		return this.resolveNodeCommand(
			Settings.getJestCommand(),
			'jest',
			'jest',
			filePath,
		);
	}

	public getVitestCommand(filePath?: string): string {
		return this.resolveNodeCommand(
			Settings.getVitestCommand(),
			'vitest',
			'vitest',
			filePath,
		);
	}

	/**
	 * Custom command if configured, else the package's binary resolved from
	 * the working directory of `filePath`, else `command` through the
	 * project's package manager (`pnpm exec`, `yarn`, `npx --no-install`).
	 */
	private resolveNodeCommand(
		customCommand: string | undefined,
		packageName: string,
		command: string,
		filePath?: string,
		binName?: string,
	): string {
		if (customCommand) {
			return this.resolveVariables(customCommand, filePath);
		}

		const cwd = this.getCwd(filePath);
		const binaryPath = resolveBinaryPath(packageName, cwd, binName);
		return binaryPath
			? `node ${quote(binaryPath)}`
			: `${packageRunner(cwd)} ${command}`;
	}

	public getNodeTestCommand(filePath?: string): string {
		const customCommand = Settings.getNodeTestCommand();
		return customCommand
			? this.resolveVariables(customCommand, filePath)
			: 'node';
	}

	public get bunCommand(): string {
		return 'bun';
	}

	public get denoCommand(): string {
		return 'deno';
	}

	public getPlaywrightCommand(filePath?: string): string {
		const customCommand = Settings.getPlaywrightCommand();
		if (customCommand) {
			return this.resolveVariables(customCommand, filePath);
		}
		return 'npx playwright';
	}

	public getRstestCommand(filePath?: string): string {
		return this.resolveNodeCommand(
			Settings.getRstestCommand(),
			'@rstest/core',
			'rstest',
			filePath,
			'rstest',
		);
	}

	public getTestCommand(filePath?: string): string {
		const framework = filePath ? getTestFrameworkForFile(filePath) : undefined;
		return getFramework(framework).getCommand(this, filePath);
	}

	public get playwrightRunOptions(): string[] | null {
		return Settings.getPlaywrightRunOptions();
	}

	public get playwrightDebugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getPlaywrightDebugOptions();
	}

	public buildTestArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			this.getTestFramework(filePath),
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	private buildFrameworkArgs(
		name: TestFrameworkName | undefined,
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[],
	): string[] {
		const framework = getFramework(name);
		return framework.buildArgs(
			filePath,
			testName,
			withQuotes,
			options,
			framework.getConfigPath(this, filePath),
			framework.getRunOptions(this),
		);
	}

	public get enableESM(): boolean {
		return Settings.isESMEnabled();
	}

	/**
	 * Environment for a run of `framework`: enableESM adds the flag Jest needs
	 * for ES modules to the NODE_OPTIONS that are already set.
	 */
	public getEnvironmentForRun(
		framework: TestFrameworkName | undefined,
	): Record<string, string> | undefined {
		if (!this.enableESM || !getFramework(framework).needsVmModulesForESM) {
			return undefined;
		}
		const nodeOptions = (process.env.NODE_OPTIONS ?? '')
			.split(/\s+/)
			.filter(Boolean);
		return {
			NODE_OPTIONS: nodeOptions.includes(VM_MODULES_FLAG)
				? nodeOptions.join(' ')
				: [...nodeOptions, VM_MODULES_FLAG].join(' '),
		};
	}

	public getTestFramework(filePath?: string): TestFrameworkName | undefined {
		if (filePath) {
			return getTestFrameworkForFile(filePath);
		}
		const editor = vscode.window.activeTextEditor;
		if (editor) {
			return getTestFrameworkForFile(editor.document.uri.fsPath);
		}
		return undefined;
	}

	public get changeDirectoryToWorkspaceRoot(): boolean {
		return Settings.isChangeDirectoryToWorkspaceRoot();
	}

	public get preserveEditorFocus(): boolean {
		return Settings.isPreserveEditorFocus();
	}

	/**
	 * Working directory for running `filePath`. Without a path, the active
	 * editor's file is used, which is only right for editor-driven commands:
	 * Test Explorer runs must pass the test file.
	 */
	public getCwd(filePath?: string): string {
		return (
			this.getProjectPathFromConfig(filePath) ||
			this.getPackagePath(filePath) ||
			this.getWorkspaceFolderPath(filePath)
		);
	}

	/**
	 * Working directory for a Test Explorer run of `filePath`.
	 *
	 * Jest, Vitest and Rstest report their project directory (where the config
	 * lives). For the other frameworks the detected directory is just the test
	 * file's folder, so they run from the directory of their nearest config
	 * (deno.json, bun.lock, playwright.config.*): Deno and Playwright look for
	 * it in the working directory, not next to the test file. Without a
	 * config they run from the nearest package.json, else the workspace.
	 */
	public getTestRunCwd(filePath: string): string {
		const projectPath = this.getProjectPathFromConfig(filePath);
		if (projectPath) {
			return projectPath;
		}

		const result = findTestFrameworkDirectory(filePath);
		if (result && PROJECT_DIRECTORY_FRAMEWORKS.has(result.framework)) {
			return normalizePath(result.directory);
		}

		const workspaceFolderPath = this.getWorkspaceFolderPath(filePath);
		const configPath =
			(result && this.findConfigPath(filePath, undefined, result.framework)) ||
			resolveConfigPathInTree(
				['package.json'],
				isDirectory(filePath) ? filePath : dirname(filePath),
				workspaceFolderPath,
			);

		return configPath ? dirname(configPath) : workspaceFolderPath;
	}

	private getProjectPathFromConfig(filePath?: string): string | undefined {
		const projectPath = Settings.getProjectPath();
		if (projectPath) {
			return resolve(this.getWorkspaceFolderPath(filePath), projectPath);
		}
		return undefined;
	}

	public get useNearestConfig(): boolean | undefined {
		return Settings.isUseNearestConfig();
	}

	private getPackagePath(filePath?: string): string {
		const uri = this.getContextUri(filePath);
		if (!uri) {
			return '';
		}

		const result = findTestFrameworkDirectory(uri.fsPath);
		return result ? normalizePath(result.directory) : '';
	}

	/**
	 * `value` with VS Code variables such as `${workspaceFolder}` replaced,
	 * resolved against the workspace folder of `filePath`.
	 */
	public resolveVariables(value: string, filePath?: string): string {
		return resolveVariables(value, this.getWorkspaceFolderPath(filePath));
	}

	private getWorkspaceFolderPath(filePath?: string): string {
		const uri = this.getContextUri(filePath);
		const workspaceFolder = uri
			? vscode.workspace.getWorkspaceFolder(uri)
			: undefined;

		return (
			workspaceFolder?.uri.fsPath ||
			vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ||
			''
		);
	}

	private getContextUri(filePath?: string): vscode.Uri | undefined {
		return filePath
			? vscode.Uri.file(filePath)
			: vscode.window.activeTextEditor?.document.uri;
	}

	private getResolutionContext(targetPath?: string) {
		return {
			currentWorkspaceFolderPath: this.getWorkspaceFolderPath(targetPath),
			projectPathFromConfig: this.getProjectPathFromConfig(targetPath),
			useNearestConfig: this.useNearestConfig,
		};
	}

	private getConfigPath(
		targetPath: string,
		configKey: string,
		framework?: TestFrameworkName,
	): string {
		return resolveConfigPath(
			targetPath,
			configKey,
			this.getResolutionContext(targetPath),
			framework,
		);
	}

	public getJestConfigPath(targetPath: string): string {
		return this.getConfigPath(targetPath, 'jestrunner.configPath', 'jest');
	}

	public findConfigPath(
		targetPath?: string,
		targetConfigFilename?: string,
		framework?: TestFrameworkName,
	): string | undefined {
		return findConfigPath(
			targetPath,
			this.getResolutionContext(targetPath),
			targetConfigFilename,
			framework,
		);
	}

	public getVitestConfigPath(targetPath: string): string {
		return this.getConfigPath(
			targetPath,
			'jestrunner.vitestConfigPath',
			'vitest',
		);
	}

	public getRstestConfigPath(targetPath: string): string {
		return this.findConfigPath(targetPath, undefined, 'rstest') || '';
	}

	public get runOptions(): string[] | null {
		return Settings.getJestRunOptions();
	}

	public get debugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getJestDebugOptions();
	}

	public get vitestDebugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getVitestDebugOptions();
	}

	public get nodeTestDebugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getNodeTestDebugOptions();
	}

	public get vitestRunOptions(): string[] | null {
		return Settings.getVitestRunOptions() ?? this.runOptions;
	}

	public get nodeTestRunOptions(): string[] | null {
		return Settings.getNodeTestRunOptions();
	}

	public get bunRunOptions(): string[] | null {
		return Settings.getBunRunOptions();
	}

	public get denoRunOptions(): string[] | null {
		return Settings.getDenoRunOptions();
	}

	public get bunDebugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getBunDebugOptions();
	}

	public get denoDebugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getDenoDebugOptions();
	}

	public get rstestRunOptions(): string[] | null {
		return Settings.getRstestRunOptions();
	}

	public get rstestDebugOptions(): Partial<vscode.DebugConfiguration> {
		return Settings.getRstestDebugOptions();
	}

	public get isCodeLensEnabled(): boolean {
		return Settings.isCodeLensEnabled();
	}

	public get codeLensOptions(): CodeLensOption[] {
		return Settings.getCodeLensOptions();
	}

	public getAllPotentialSourceFiles(): string {
		// Return a broad pattern to catch all potential test files
		// Actual filtering is done by isTestFile() which reads patterns
		// from framework configs (Jest testMatch / Vitest include)
		return '**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}';
	}

	public buildJestArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'jest',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public buildVitestArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'vitest',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public buildNodeTestArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'node-test',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public buildBunArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'bun',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public buildDenoArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'deno',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public buildPlaywrightArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'playwright',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public buildRstestArgs(
		filePath: string,
		testName: string | undefined,
		withQuotes: boolean,
		options: string[] = [],
	): string[] {
		return this.buildFrameworkArgs(
			'rstest',
			filePath,
			testName,
			withQuotes,
			options,
		);
	}

	public getDebugConfiguration(
		filePath?: string,
		testName?: string,
	): vscode.DebugConfiguration {
		return getDebugConfiguration(this, filePath, testName);
	}
}
