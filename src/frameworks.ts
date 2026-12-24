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

/**
 * Everything that differs between the frameworks when running them. How they
 * are detected is defined in testDetection/frameworkDefinitions.ts.
 */
export interface FrameworkRunDefinition {
	getCommand(config: TestRunnerConfig, filePath?: string): string;
	/** Config file passed to the runner; empty when none is passed. */
	getConfigPath(config: TestRunnerConfig, filePath: string): string;
	getRunOptions(config: TestRunnerConfig): string[] | null;
	getDebugOptions(): Partial<vscode.DebugConfiguration>;
	buildArgs: BuildArgsFn;
}

const noConfigPath = () => '';

const frameworks: Record<TestFrameworkName, FrameworkRunDefinition> = {
	jest: {
		getCommand: (config, filePath) => config.getJestCommand(filePath),
		getConfigPath: (config, filePath) => config.getJestConfigPath(filePath),
		getRunOptions: (config) => config.runOptions,
		getDebugOptions: Settings.getJestDebugOptions,
		buildArgs: buildJestArgs,
	},
	vitest: {
		getCommand: (config, filePath) => config.getVitestCommand(filePath),
		getConfigPath: (config, filePath) => config.getVitestConfigPath(filePath),
		getRunOptions: (config) => config.vitestRunOptions,
		getDebugOptions: Settings.getVitestDebugOptions,
		buildArgs: buildVitestArgs,
	},
	'node-test': {
		getCommand: (config, filePath) => config.getNodeTestCommand(filePath),
		getConfigPath: noConfigPath,
		getRunOptions: (config) => config.nodeTestRunOptions,
		getDebugOptions: Settings.getNodeTestDebugOptions,
		buildArgs: buildNodeTestArgs,
	},
	bun: {
		getCommand: (config) => config.bunCommand,
		getConfigPath: noConfigPath,
		getRunOptions: (config) => config.bunRunOptions,
		getDebugOptions: Settings.getBunDebugOptions,
		buildArgs: buildBunArgs,
	},
	deno: {
		getCommand: (config) => config.denoCommand,
		getConfigPath: noConfigPath,
		getRunOptions: (config) => config.denoRunOptions,
		getDebugOptions: Settings.getDenoDebugOptions,
		buildArgs: buildDenoArgs,
	},
	playwright: {
		getCommand: (config, filePath) => config.getPlaywrightCommand(filePath),
		getConfigPath: noConfigPath,
		getRunOptions: (config) => config.playwrightRunOptions,
		getDebugOptions: Settings.getPlaywrightDebugOptions,
		buildArgs: buildPlaywrightArgs,
	},
	rstest: {
		getCommand: (config, filePath) => config.getRstestCommand(filePath),
		getConfigPath: (config, filePath) => config.getRstestConfigPath(filePath),
		getRunOptions: (config) => config.rstestRunOptions,
		getDebugOptions: Settings.getRstestDebugOptions,
		buildArgs: buildRstestArgs,
	},
};

/** Files without a detected framework are run with Jest. */
export const getFramework = (
	name: TestFrameworkName | undefined,
): FrameworkRunDefinition => frameworks[name ?? 'jest'];
