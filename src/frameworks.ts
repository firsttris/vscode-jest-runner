import type * as vscode from 'vscode';
import * as Settings from './config/Settings';
import {
	type BuildArgsFn,
	buildBunArgs,
	buildDenoArgs,
	buildJestArgs,
	buildNodeTestArgs,
	buildPlaywrightArgs,
	buildRstestArgs,
	buildVitestArgs,
} from './frameworkAdapters';
import type { TestFrameworkName } from './testDetection/frameworkDefinitions';
import type { TestRunnerConfig } from './testRunnerConfig';

export type FrameworkAction =
	| 'watch'
	| 'updateSnapshots'
	| 'coverage'
	| 'currentFileCoverage';

/**
 * Everything that differs between the frameworks when running them. How they
 * are detected is defined in testDetection/frameworkDefinitions.ts.
 */
export interface FrameworkRunDefinition {
	label: string;
	/** Options that start each supported action; a missing one is unsupported. */
	actions: Partial<Record<FrameworkAction, readonly string[]>>;
	getCommand(config: TestRunnerConfig, filePath?: string): string;
	/** Config file passed to the runner; empty when none is passed. */
	getConfigPath(config: TestRunnerConfig, filePath: string): string;
	getRunOptions(filePath: string | undefined): string[] | null;
	getDebugOptions(
		filePath: string | undefined,
	): Partial<vscode.DebugConfiguration>;
	buildArgs: BuildArgsFn;
	/** Whether enableESM applies; the others support ES modules natively. */
	needsVmModulesForESM?: boolean;
}

const noConfigPath = () => '';

const frameworks: Record<TestFrameworkName, FrameworkRunDefinition> = {
	jest: {
		label: 'Jest',
		actions: {
			watch: ['--watch'],
			updateSnapshots: ['-u'],
			coverage: ['--coverage'],
			currentFileCoverage: ['--collectCoverageFrom'],
		},
		needsVmModulesForESM: true,
		getCommand: (config, filePath) => config.getJestCommand(filePath),
		getConfigPath: (config, filePath) => config.getJestConfigPath(filePath),
		getRunOptions: Settings.getJestRunOptions,
		getDebugOptions: Settings.getJestDebugOptions,
		buildArgs: buildJestArgs,
	},
	vitest: {
		label: 'Vitest',
		actions: {
			watch: ['--watch'],
			updateSnapshots: ['-u'],
			coverage: ['--coverage'],
			currentFileCoverage: ['--coverage.include'],
		},
		getCommand: (config, filePath) => config.getVitestCommand(filePath),
		getConfigPath: (config, filePath) => config.getVitestConfigPath(filePath),
		getRunOptions: (filePath) =>
			Settings.getVitestRunOptions(filePath) ??
			Settings.getJestRunOptions(filePath),
		getDebugOptions: Settings.getVitestDebugOptions,
		buildArgs: buildVitestArgs,
	},
	'node-test': {
		label: 'The Node.js test runner',
		actions: {
			watch: ['--watch'],
			updateSnapshots: ['--test-update-snapshots'],
			coverage: ['--coverage'],
			currentFileCoverage: ['--test-coverage-include'],
		},
		getCommand: (config, filePath) => config.getNodeTestCommand(filePath),
		getConfigPath: noConfigPath,
		getRunOptions: Settings.getNodeTestRunOptions,
		getDebugOptions: Settings.getNodeTestDebugOptions,
		buildArgs: buildNodeTestArgs,
	},
	bun: {
		label: 'Bun',
		actions: {
			watch: ['--watch'],
			updateSnapshots: ['-u'],
			coverage: ['--coverage'],
		},
		getCommand: (config) => config.bunCommand,
		getConfigPath: noConfigPath,
		getRunOptions: Settings.getBunRunOptions,
		getDebugOptions: Settings.getBunDebugOptions,
		buildArgs: buildBunArgs,
	},
	deno: {
		label: 'Deno',
		actions: {
			watch: ['--watch'],
			// Read by assertSnapshot of @std/testing from the script's arguments.
			updateSnapshots: ['--', '--update'],
			coverage: ['--coverage'],
		},
		getCommand: (config) => config.denoCommand,
		getConfigPath: noConfigPath,
		getRunOptions: Settings.getDenoRunOptions,
		getDebugOptions: Settings.getDenoDebugOptions,
		buildArgs: buildDenoArgs,
	},
	playwright: {
		label: 'Playwright',
		actions: {
			updateSnapshots: ['-u'],
		},
		getCommand: (config, filePath) => config.getPlaywrightCommand(filePath),
		getConfigPath: noConfigPath,
		getRunOptions: Settings.getPlaywrightRunOptions,
		getDebugOptions: Settings.getPlaywrightDebugOptions,
		buildArgs: buildPlaywrightArgs,
	},
	rstest: {
		label: 'Rstest',
		actions: {
			watch: ['--watch'],
			updateSnapshots: ['-u'],
			coverage: ['--coverage'],
			currentFileCoverage: ['--coverage.include'],
		},
		getCommand: (config, filePath) => config.getRstestCommand(filePath),
		getConfigPath: (config, filePath) => config.getRstestConfigPath(filePath),
		getRunOptions: Settings.getRstestRunOptions,
		getDebugOptions: Settings.getRstestDebugOptions,
		buildArgs: buildRstestArgs,
	},
};

/** Files without a detected framework are run with Jest. */
export const getFramework = (
	name: TestFrameworkName | undefined,
): FrameworkRunDefinition => frameworks[name ?? 'jest'];

/** The options the commands and Test Explorer profiles pass for an action. */
const ACTION_OF_OPTION: Readonly<Record<string, FrameworkAction>> = {
	'--watch': 'watch',
	'-u': 'updateSnapshots',
	'--coverage': 'coverage',
};

const ACTION_LABELS: Record<FrameworkAction, string> = {
	watch: 'watch mode',
	updateSnapshots: 'updating snapshots',
	coverage: 'coverage',
	currentFileCoverage: 'limiting coverage to the current file',
};

export const supportsAction = (
	name: TestFrameworkName | undefined,
	action: FrameworkAction,
): boolean => getFramework(name).actions[action] !== undefined;

export class UnsupportedActionError extends Error {
	constructor(name: TestFrameworkName | undefined, action: FrameworkAction) {
		super(
			`${getFramework(name).label} does not support ${ACTION_LABELS[action]}.`,
		);
	}
}

/** The options that start `action`, or an UnsupportedActionError. */
export const getActionOptions = (
	name: TestFrameworkName | undefined,
	action: FrameworkAction,
): readonly string[] => {
	const options = getFramework(name).actions[action];
	if (!options) throw new UnsupportedActionError(name, action);
	return options;
};

/**
 * Translates the options of a command or profile (`--watch`, `-u`,
 * `--coverage`) to those of the framework. Not meant for the run options a
 * user configured, which are passed on verbatim.
 */
export const translateActionOptions = (
	name: TestFrameworkName | undefined,
	options: readonly string[],
): string[] =>
	options.flatMap((option) => {
		const action = ACTION_OF_OPTION[option];
		return action ? getActionOptions(name, action) : [option];
	});
