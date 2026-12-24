/**
 * What the end-to-end tests share: a temporary workspace that uses the
 * runners of this repository, the VS Code mock on top of it, and helpers to
 * run tests as the Test Explorer and the CodeLens do.
 *
 * Every test file calls `useWorkspace()` and mocks `vscode` itself, because
 * Jest hoists `jest.mock` only within a file.
 */
import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { CoverageProvider } from '../coverageProvider';
import {
	CancellationTokenSource,
	type TestController,
	type TestItem,
	TestRun,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from '../test/__mocks__/vscode';
import { TestRunExecutor } from '../testController/TestRunExecutor';
import { getOrCreateFileTestItem, parseTestsInFile } from '../testDiscovery';
import { TestRunner } from '../testRunner';
import { TestRunnerConfig } from '../testRunnerConfig';
import { stripAnsi } from '../utils/ShellUtils';

const IS_WINDOWS = process.platform === 'win32';
const REPO_ROOT = path.resolve(__dirname, '../..');

/** Names that need quoting in every shell, each for another reason. */
export const SPECIAL_NAMES = [
	'costs $5 `now`',
	`it's "quoted"`,
	'50% (done) [x]',
	'a|b & c > d',
];

/**
 * `failingPlain` makes a copy whose "plain" fails at the same line and in the
 * same describe block, so only the file tells the two apart.
 */
const namesTestFile = (header: string, failingPlain = false) => `${header}
describe('names', () => {
${SPECIAL_NAMES.map((name) => `\tit(${JSON.stringify(name)}, () => {});`).join('\n')}
\tit('plain', () => {${failingPlain ? ' expect(1).toBe(2); ' : ''}});
\tit('fails', () => {
\t\texpect(1).toBe(2);
\t});
});
`;

export let root: string;
export let linkedRoot: string;
/** Root of the workspace as VS Code opened it. */
let workspaceRoot: string;
export let settings: Record<string, unknown>;
export let logs: string[];

export const write = (relativePath: string, content: string) => {
	const file = path.join(root, relativePath);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
	return file;
};

/** Points the VS Code mock at `folder` instead of the real workspace path. */
export const openWorkspace = (folder: string) => {
	workspaceRoot = folder;
};

/** Creates the workspace before the tests of a file, `addFixtures` fills it. */
export const useWorkspace = (addFixtures: () => void) => {
	jest.setTimeout(180_000);
	// The runners inherit the environment, and Playwright refuses to start in
	// what looks like a Jest worker.
	delete process.env.JEST_WORKER_ID;

	beforeAll(() => {
		// A space in the path, as under "C:\Users\John Doe", must survive quoting.
		root = path.join(
			fs.realpathSync.native(
				fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-e2e-')),
			),
			'my workspace',
		);
		fs.mkdirSync(root);
		// The runners are resolved from the fixtures like from a real project.
		fs.symlinkSync(
			path.join(REPO_ROOT, 'node_modules'),
			path.join(root, 'node_modules'),
			'junction',
		);
		write('package.json', JSON.stringify({ name: 'e2e', private: true }));

		addFixtures();

		// The same workspace opened through a symlink (as /var on macOS, which
		// links to /private/var), while runners report the resolved paths.
		linkedRoot = path.join(path.dirname(root), 'linked workspace');
		fs.symlinkSync(root, linkedRoot, 'junction');
	});

	afterAll(() => {
		// Removes the junctions first, never what they point to.
		for (const link of [path.join(root, 'node_modules'), linkedRoot]) {
			try {
				fs.unlinkSync(link);
			} catch {
				fs.rmdirSync(link);
			}
		}
		fs.rmSync(path.dirname(root), { recursive: true, force: true });
	});

	beforeEach(() => {
		settings = {};
		cacheManager.invalidateAll();
		logs = [];
		workspaceRoot = root;
		jest
			.spyOn(vscode.workspace, 'getConfiguration')
			.mockImplementation(() => new WorkspaceConfiguration(settings) as any);
		jest
			.spyOn(vscode.workspace, 'getWorkspaceFolder')
			.mockImplementation(() => workspaceFolder() as any);
		jest.spyOn(vscode.window, 'createOutputChannel').mockReturnValue({
			appendLine: (line: string) => logs.push(line),
		} as any);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});
};

const workspaceFolder = () => new WorkspaceFolder(Uri.file(workspaceRoot));

/** Fails with the extension's log, since CI output is all there is. */
export const withLogs = (assertion: () => void) => {
	try {
		assertion();
	} catch (error) {
		console.log(`Extension log:\n${logs.join('\n')}`);
		throw error;
	}
};

/** Discovers the tests of `relativePath` as the Test Explorer does. */
export const discover = (controller: TestController, relativePath: string) => {
	const file = path.join(workspaceRoot, relativePath);
	const fileItem = getOrCreateFileTestItem(
		controller as any,
		workspaceFolder() as any,
		file,
	) as unknown as TestItem;
	parseTestsInFile(file, fileItem as any, controller as any);

	// The mock does not link children to their parents like VS Code.
	const link = (item: TestItem) =>
		item.children.forEach((child) => {
			child.parent = item;
			link(child);
		});
	link(fileItem);
	return fileItem;
};

export const findTest = (item: TestItem, label: string): TestItem => {
	let found: TestItem | undefined;
	const search = (current: TestItem) => {
		if (current.label === label && current.children.size === 0) {
			found = current;
		}
		current.children.forEach(search);
	};
	search(item);
	if (!found) throw new Error(`No test "${label}" in ${item.id}`);
	return found;
};

const labels = (mock: jest.Mock) =>
	mock.mock.calls.map(([test]) => test.label as string).sort();

/** "file > label" of each reported test. */
const inFiles = (mock: jest.Mock) =>
	mock.mock.calls
		.map(([test]) => `${path.basename(test.uri.fsPath)} > ${test.label}`)
		.sort();

/** Runs `include` through the Test Explorer's run handler. */
export const runTests = async (
	controller: TestController,
	include: TestItem[],
	token = new CancellationTokenSource().token,
	collectCoverage = false,
) => {
	const run = new TestRun();
	controller.createTestRun.mockReturnValue(run);
	const executor = new TestRunExecutor(
		controller as any,
		new TestRunnerConfig(),
		new CoverageProvider(),
	);
	const request = { include, exclude: [] } as any;
	await (collectCoverage
		? executor.coverageHandler(request, token as any)
		: executor.runHandler(request, token as any));
	return {
		passed: labels(run.passed),
		failed: labels(run.failed),
		passedInFiles: inFiles(run.passed),
		failedInFiles: inFiles(run.failed),
		skipped: labels(run.skipped),
		errored: labels(run.errored),
		messages: run.failed.mock.calls.map(([, message]) => message.message),
		failures: Object.fromEntries(
			run.failed.mock.calls.map(([test, message]) => [test.label, message]),
		),
		coveredFiles: run.addCoverage.mock.calls.map(([coverage]) =>
			path.basename(coverage.uri.fsPath),
		),
		output: run.appendOutput.mock.calls.map(([text]) => text).join(''),
	};
};

/** The Jest and Vitest projects with the special test names. */
export const addJestAndVitestProjects = () => {
	write(
		'jest-project/package.json',
		JSON.stringify({
			name: 'jest-project',
			scripts: { test: 'jest' },
			devDependencies: { jest: '*' },
		}),
	);
	write('jest-project/jest.config.js', 'module.exports = {};\n');
	write('jest-project/names.test.js', namesTestFile(''));
	write('jest-project/other.test.js', namesTestFile('', true));
	write(
		'jest-project/slow.test.js',
		`it('sleeps', async () => {
	require('node:fs').writeFileSync(${JSON.stringify(path.join(root, 'slow.pid'))}, String(process.pid));
	await new Promise((resolve) => setTimeout(resolve, 120000));
});
`,
	);

	write(
		'vitest-project/package.json',
		JSON.stringify({
			name: 'vitest-project',
			type: 'module',
			devDependencies: { vitest: '*' },
		}),
	);
	write('vitest-project/vitest.config.mjs', 'export default { test: {} };\n');
	write(
		'vitest-project/names.test.js',
		namesTestFile("import { describe, expect, it } from 'vitest';"),
	);
	write(
		'vitest-project/other.test.js',
		namesTestFile("import { describe, expect, it } from 'vitest';", true),
	);
};

export const readIfExists = (file: string) =>
	fs.existsSync(file) ? fs.readFileSync(file, 'utf8') || undefined : undefined;

export const isRunning = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

export const waitFor = async <T>(
	condition: () => T | undefined | false,
	timeout = 60_000,
): Promise<T> => {
	const start = Date.now();
	for (;;) {
		const value = condition();
		if (value) return value;
		if (Date.now() - start > timeout) {
			throw new Error(`Timed out after ${timeout}ms`);
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
};

type Shell = {
	name: string;
	path: string;
	args: (command: string) => string[];
};

const powerShellArgs = (command: string) => [
	'-NoProfile',
	'-NonInteractive',
	'-Command',
	command,
];

export const SHELLS: Shell[] = (
	IS_WINDOWS
		? [
				{
					name: 'Windows PowerShell',
					path: 'powershell.exe',
					args: powerShellArgs,
				},
				{ name: 'PowerShell', path: 'pwsh.exe', args: powerShellArgs },
				{
					name: 'cmd',
					path: 'cmd.exe',
					// As VS Code's terminal: the line is read as typed.
					args: (command: string) => ['/d', '/s', '/c', `"${command}"`],
				},
				{
					name: 'Git Bash',
					path: 'C:\\Program Files\\Git\\bin\\bash.exe',
					args: (command: string) => ['-c', command],
				},
			]
		: [
				{ name: 'bash', path: '/bin/bash', args: (command) => ['-c', command] },
				{ name: 'zsh', path: '/bin/zsh', args: (command) => ['-c', command] },
			]
).filter((shell) => !spawnSync(shell.path, shell.args('exit 0')).error);

export const runInShell = (shell: Shell, command: string, cwd: string) =>
	new Promise<{ code: number | null; output: string }>((resolve) => {
		let output = '';
		const child = spawn(shell.path, shell.args(command), {
			cwd,
			windowsVerbatimArguments: shell.name === 'cmd',
			env: { ...process.env, FORCE_COLOR: '0' },
		});
		child.stdout.on('data', (chunk) => {
			output += chunk;
		});
		child.stderr.on('data', (chunk) => {
			output += chunk;
		});
		child.on('close', (code) => resolve({ code, output: stripAnsi(output) }));
	});

/**
 * The command the "Run" CodeLens sends to the terminal of `shell`, for the
 * test matched by `testNamePattern` or the whole file.
 */
export const buildTerminalCommand = (
	shell: Shell,
	file: string,
	testNamePattern?: string,
) => {
	const env = vscode.env as { shell: string };
	const previousShell = env.shell;
	env.shell = shell.path;
	const config = new TestRunnerConfig();
	const runner = new TestRunner(config);
	try {
		const command = (
			runner as unknown as {
				buildCommand(file: string, testName?: string): string;
			}
		).buildCommand(file, testNamePattern);
		return { command, cwd: config.getTestRunCwd(file) };
	} finally {
		runner.dispose();
		env.shell = previousShell;
	}
};
