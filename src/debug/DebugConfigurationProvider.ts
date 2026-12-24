import type * as vscode from 'vscode';
import * as Settings from '../config/Settings';
import { getFramework } from '../frameworks';
import type { TestFrameworkName } from '../testDetection/frameworkDefinitions';
import type { TestRunnerConfig } from '../testRunnerConfig';
import { appendUniqueArgs, prependUniqueArgs } from '../utils/ArgUtils';
import { logWarning } from '../utils/Logger';
import { resolveBinaryPath } from '../utils/ResolverUtils';
import { parseCommandAndEnv } from '../utils/ShellUtils';
import { resolveTestNameStringInterpolation } from '../utils/TestNameUtils';

const resolveCommand = (
	config: TestRunnerConfig,
	command: string | undefined,
	filePath?: string,
): string | undefined =>
	command ? config.resolveVariables(command, filePath) : command;

export const getDebugConfiguration = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const framework = config.getTestFramework(filePath) ?? 'jest';
	const debugConfig = debugConfigBuilders[framework](
		config,
		filePath,
		testName,
	);

	// The debug options are spread into the base config, but the args built
	// for the test file replace theirs, so they are appended here.
	const userArgs = getFramework(framework).getDebugOptions(filePath).args;
	return Array.isArray(userArgs) && userArgs.length > 0
		? { ...debugConfig, args: [...(debugConfig.args ?? []), ...userArgs] }
		: debugConfig;
};

const getBunDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const withTestName = testName
		? [
				'test',
				'--inspect-wait',
				'-t',
				resolveTestNameStringInterpolation(testName),
			]
		: ['test', '--inspect-wait'];
	const runtimeArgs = appendUniqueArgs(
		withTestName,
		config.getRunOptions('bun', filePath),
	);

	const debugConfig: vscode.DebugConfiguration = {
		...createDebugConfigBase(
			config,
			'Debug Bun Tests',
			'bun',
			config.getDebugOptions('bun', filePath),
			filePath,
		),
		args: [],
		program: filePath,
		runtimeArgs,
	};

	return debugConfig;
};

const getDenoDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const withTestName = testName
		? [
				'test',
				'--inspect-brk',
				'--allow-all',
				'--filter',
				resolveTestNameStringInterpolation(testName),
			]
		: ['test', '--inspect-brk', '--allow-all'];
	const withRunOptions = appendUniqueArgs(
		withTestName,
		config.getRunOptions('deno', filePath),
	);
	const runtimeArgs = filePath ? [...withRunOptions, filePath] : withRunOptions;

	const debugConfig: vscode.DebugConfiguration = {
		...createDebugConfigBase(
			config,
			'Debug Deno Tests',
			'node',
			config.getDebugOptions('deno', filePath),
			filePath,
		),
		port: 9229,
		runtimeExecutable: 'deno',
		runtimeArgs,
		attachSimplePort: 9229,
		args: [],
	};

	return debugConfig;
};

const getNodeTestDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const customCommand = resolveCommand(
		config,
		Settings.getNodeTestCommand(filePath),
		filePath,
	);
	const commandState = getProgramCommandState(customCommand);
	const baseRuntimeArgs = commandState.program
		? appendUniqueArgs(commandState.args, ['--test'])
		: customCommand
			? []
			: ['--test'];
	const resolvedTestName = testName
		? testName.includes('%')
			? resolveTestNameStringInterpolation(testName)
			: testName
		: undefined;
	const runtimeArgsWithTestName = resolvedTestName
		? [...baseRuntimeArgs, '--test-name-pattern', resolvedTestName]
		: baseRuntimeArgs;
	const runtimeArgs = appendUniqueArgs(
		runtimeArgsWithTestName,
		config.getRunOptions('node-test', filePath),
	);
	const debugEnv = mergeEnv(
		commandState.env,
		config.getDebugOptions('node-test', filePath).env,
	);

	return {
		...createDebugConfigBase(
			config,
			'Debug Node.js Tests',
			'node',
			config.getDebugOptions('node-test', filePath),
			filePath,
		),
		args: [],
		program: filePath || '',
		runtimeArgs,
		runtimeExecutable: commandState.program,
		env: debugEnv,
	};
};

const getRstestDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const commandState = getProgramCommandState(
		resolveCommand(config, Settings.getRstestCommand(filePath), filePath),
	);
	const debugArgsWithFile = withFileArgs(commandState.args, filePath, (path) =>
		config.buildRstestArgs(path, testName, false),
	);
	const executableState = resolveProgramOrNpx(
		commandState.program,
		resolveBinaryPath('@rstest/core', config.getCwd(filePath), 'rstest'),
		'rstest',
		debugArgsWithFile,
		'Could not resolve rstest binary path, falling back to npx',
	);
	const debugEnv = mergeEnv(
		commandState.env,
		config.getDebugOptions('rstest', filePath).env,
	);

	return {
		...createDebugConfigBase(
			config,
			'Debug Rstest Tests',
			'node',
			config.getDebugOptions('rstest', filePath),
			filePath,
		),
		...executableState,
		env: debugEnv,
	};
};

const getVitestDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const commandState = getProgramCommandState(
		resolveCommand(config, Settings.getVitestCommand(filePath), filePath),
	);
	const debugArgsWithFile = withFileArgs(commandState.args, filePath, (path) =>
		config.buildVitestArgs(path, testName, false),
	);
	const executableState = resolveProgramOrNpx(
		commandState.program,
		resolveBinaryPath('vitest', config.getCwd(filePath)),
		'vitest',
		debugArgsWithFile,
		'Could not resolve vitest binary path, falling back to npx',
	);
	const mergedEnv = mergeEnv(
		commandState.env,
		config.getDebugOptions('vitest', filePath).env,
	);

	return {
		...createDebugConfigBase(
			config,
			'Debug Vitest Tests',
			'node',
			config.getDebugOptions('vitest', filePath),
			filePath,
		),
		...executableState,
		env: optionalEnv(mergedEnv),
	};
};

const getPlaywrightDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const commandState = getProgramCommandState(
		resolveCommand(config, Settings.getPlaywrightCommand(filePath), filePath),
	);
	const debugArgsWithFile = withFileArgs(commandState.args, filePath, (path) =>
		config.buildPlaywrightArgs(path, testName, false),
	);
	const debugArgs = appendUniqueArgs(debugArgsWithFile, ['--workers=1']);
	const executableState = resolveProgramOrNpx(
		commandState.program,
		resolveBinaryPath(
			'@playwright/test',
			config.getCwd(filePath),
			'playwright',
		),
		'playwright',
		debugArgs,
		'Could not resolve playwright binary path, falling back to npx',
	);
	const debugEnv = mergeEnv(
		commandState.env,
		config.getDebugOptions('playwright', filePath).env,
	);

	return {
		...createDebugConfigBase(
			config,
			'Debug Playwright Tests',
			'node',
			config.getDebugOptions('playwright', filePath),
			filePath,
		),
		...executableState,
		env: debugEnv,
	};
};

const getJestDebugConfig = (
	config: TestRunnerConfig,
	filePath?: string,
	testName?: string,
): vscode.DebugConfiguration => {
	const baseDebugEnv = config.getEnvironmentForRun('jest', filePath);
	const commandState = getProgramCommandState(
		resolveCommand(config, Settings.getJestCommand(filePath), filePath),
	);
	const debugOptions = config.getDebugOptions('jest', filePath);
	const debugOptionsRuntimeExecutable = debugOptions.runtimeExecutable;
	const hasCustomRuntimeExecutable =
		typeof debugOptionsRuntimeExecutable === 'string' &&
		debugOptionsRuntimeExecutable.length > 0;

	if (hasCustomRuntimeExecutable) {
		const runtimeArgs = appendUniqueArgs(
			Array.isArray(debugOptions.runtimeArgs) ? debugOptions.runtimeArgs : [],
			filePath ? config.buildJestArgs(filePath, testName, false) : [],
		);
		const debugEnv = mergeEnv(baseDebugEnv, commandState.env, debugOptions.env);

		return {
			...createDebugConfigBase(
				config,
				'Debug Jest Tests',
				'node',
				debugOptions,
				filePath,
			),
			program: undefined,
			args: [],
			runtimeExecutable: debugOptionsRuntimeExecutable,
			runtimeArgs,
			env: optionalEnv(debugEnv),
		};
	}

	const debugArgsWithFile = withFileArgs(commandState.args, filePath, (path) =>
		config.buildJestArgs(path, testName, false),
	);
	const executableState = commandState.program
		? resolveCommandExecution(commandState.program, debugArgsWithFile)
		: resolveProgramOrNpx(
				undefined,
				resolveBinaryPath('jest', config.getCwd(filePath)),
				'jest',
				prependUniqueArgs(debugArgsWithFile, ['--runInBand']),
				'Could not resolve jest binary path, falling back to npx',
			);
	const debugEnv = mergeEnv(baseDebugEnv, commandState.env, debugOptions.env);

	return {
		...createDebugConfigBase(
			config,
			'Debug Jest Tests',
			'node',
			debugOptions,
			filePath,
		),
		...executableState,
		env: optionalEnv(debugEnv),
	};
};

const debugConfigBuilders: Record<
	TestFrameworkName,
	(
		config: TestRunnerConfig,
		filePath?: string,
		testName?: string,
	) => vscode.DebugConfiguration
> = {
	jest: getJestDebugConfig,
	vitest: getVitestDebugConfig,
	'node-test': getNodeTestDebugConfig,
	bun: getBunDebugConfig,
	deno: getDenoDebugConfig,
	playwright: getPlaywrightDebugConfig,
	rstest: getRstestDebugConfig,
};

const createDebugConfigBase = (
	config: TestRunnerConfig,
	name: string,
	type: string,
	options: Partial<vscode.DebugConfiguration>,
	filePath?: string,
): vscode.DebugConfiguration => ({
	console: 'integratedTerminal',
	internalConsoleOptions: 'neverOpen',
	name,
	request: 'launch',
	type,
	// Same directory as a Test Explorer run, so Playwright and Deno find
	// their config when debugging too.
	cwd: config.changesDirectory(filePath)
		? filePath
			? config.getTestRunCwd(filePath)
			: config.getCwd()
		: undefined,
	...options,
});

const withFileArgs = (
	baseArgs: string[],
	filePath: string | undefined,
	buildArgs: (filePath: string) => string[],
): string[] =>
	filePath ? appendUniqueArgs(baseArgs, buildArgs(filePath)) : baseArgs;

/** Executable, args and leading env assignments of a custom command. */
const getProgramCommandState = (
	command?: string,
): {
	program: string | undefined;
	args: string[];
	env: Record<string, string>;
} => {
	const { env, executable, args } = parseCommandAndEnv(command ?? '');
	return executable
		? { program: executable, args, env }
		: { program: undefined, args: [], env: {} };
};

const resolveProgramOrNpx = (
	preferredProgram: string | undefined,
	resolvedProgram: string | undefined,
	npxCommand: string,
	args: string[],
	warning: string,
): {
	program: string | undefined;
	runtimeExecutable: string | undefined;
	runtimeArgs?: string[];
	args: string[];
} => {
	if (preferredProgram) {
		return resolveCommandExecution(preferredProgram, args);
	}

	if (resolvedProgram) {
		return {
			program: resolvedProgram,
			runtimeExecutable: undefined,
			args,
		};
	}

	logWarning(warning);
	return {
		program: undefined,
		runtimeExecutable: 'npx',
		args: prependUniqueArgs(args, ['--no-install', npxCommand]),
	};
};

const resolveCommandExecution = (
	executable: string,
	args: string[],
): {
	program: string | undefined;
	runtimeExecutable: string | undefined;
	runtimeArgs?: string[];
	args: string[];
} => {
	const scriptIndex = isNodeRuntimeExecutable(executable)
		? findNodeScriptIndex(args)
		: -1;
	if (scriptIndex !== -1) {
		// `node [options] <script> [args]`: the script is the program to debug,
		// the options belong to the runtime.
		return {
			program: args[scriptIndex],
			runtimeExecutable: /[\\/]/.test(executable) ? executable : undefined,
			runtimeArgs: args.slice(0, scriptIndex),
			args: args.slice(scriptIndex + 1),
		};
	}

	return {
		program: undefined,
		runtimeExecutable: executable,
		runtimeArgs: args,
		args: [],
	};
};

const NODE_OPTIONS_WITH_VALUES = new Set([
	'-r',
	'--require',
	'--import',
	'--loader',
	'--experimental-loader',
	'-C',
	'--conditions',
]);

/** Index of the script in node's arguments, skipping node's own options. */
const findNodeScriptIndex = (args: string[]): number => {
	for (let i = 0; i < args.length; i++) {
		if (NODE_OPTIONS_WITH_VALUES.has(args[i])) {
			i++;
		} else if (!args[i].startsWith('-')) {
			return i;
		}
	}
	return -1;
};

const isNodeRuntimeExecutable = (executable: string): boolean => {
	const fileName = executable.split(/[/\\]/).pop() ?? executable;
	const normalized = fileName.replace(/\.(cmd|exe)$/i, '').toLowerCase();
	return normalized === 'node' || normalized === 'iojs';
};

const mergeEnv = (
	...envs: (Record<string, string> | undefined)[]
): Record<string, string> => {
	const merged: Record<string, string> = {};

	for (const env of envs) {
		if (!env) {
			continue;
		}

		for (const [key, value] of Object.entries(env)) {
			merged[key] = value;
		}
	}

	return merged;
};

const optionalEnv = (
	env: Record<string, string>,
): Record<string, string> | undefined =>
	Object.keys(env).length > 0 ? env : undefined;
