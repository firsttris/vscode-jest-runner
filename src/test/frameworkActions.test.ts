import * as fs from 'node:fs';
import * as vscode from 'vscode';
import { buildTestArgs } from '../execution/TestArgumentBuilder';
import * as parser from '../parser';
import { TestRunnerCodeLensProvider } from '../TestRunnerCodeLensProvider';
import type { TestFrameworkName } from '../testDetection/frameworkDefinitions';
import { testFileCache } from '../testDetection/testFileCache';
import * as detection from '../testDetection/testFileDetection';
import { TestRunner } from '../testRunner';
import { TestRunnerConfig } from '../testRunnerConfig';
import {
	Document,
	TestController,
	TestItem,
	TextEditor,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

const FILE = '/workspace/src/foo.test.ts';

let settings: Record<string, unknown>;
let sent: string[];
let warning: jest.SpyInstance;

const useFramework = (framework: TestFrameworkName) =>
	jest.spyOn(detection, 'getTestFrameworkForFile').mockReturnValue(framework);

beforeEach(() => {
	settings = {};
	sent = [];
	jest
		.spyOn(vscode.workspace, 'getConfiguration')
		.mockImplementation(() => new WorkspaceConfiguration(settings) as any);
	jest
		.spyOn(vscode.workspace, 'getWorkspaceFolder')
		.mockReturnValue(new WorkspaceFolder(new Uri('/workspace')) as any);
	const document = new Document(new Uri(FILE));
	document.fileName = FILE;
	const editor = new TextEditor(document);
	editor.selection = { isEmpty: true, active: { line: 0 } };
	jest
		.spyOn(vscode.window, 'activeTextEditor', 'get')
		.mockReturnValue(editor as any);
	jest.spyOn(vscode.window, 'createTerminal').mockReturnValue({
		show: jest.fn(),
		sendText: (text: string) => sent.push(text),
		dispose: jest.fn(),
	} as any);
	warning = jest
		.spyOn(vscode.window, 'showWarningMessage')
		.mockResolvedValue(undefined);
	jest.spyOn(vscode.window, 'createOutputChannel').mockReturnValue({
		appendLine: jest.fn(),
	} as any);
	jest
		.spyOn(fs, 'existsSync')
		.mockImplementation((path) => path === '/workspace/src/foo.ts');
	jest
		.spyOn(parser, 'parse')
		.mockReturnValue({ root: { children: [] } } as any);
});

afterEach(() => jest.restoreAllMocks());

/** Arguments of the terminal command, without the quotes of either platform. */
const run = async (
	framework: TestFrameworkName,
	options: string[],
	currentFileCoverage = false,
) => {
	useFramework(framework);
	await new TestRunner(new TestRunnerConfig()).runCurrentTest(
		'works',
		options,
		currentFileCoverage,
	);
	return sent[0]?.replace(/['"]/g, '');
};

describe('actions translated for the terminal', () => {
	it.each([
		['jest', ' -u'],
		['vitest', ' -u'],
		['rstest', ' -u'],
		['bun', ' -u '],
		['playwright', ' -u'],
		['node-test', ' --test-update-snapshots '],
	] as const)('updates the snapshots of %s with%s', async (framework, flag) => {
		expect(await run(framework, ['-u'])).toContain(flag);
	});

	it('passes no -u to node, which rejects it', async () => {
		expect(await run('node-test', ['-u'])).not.toMatch(/ -u\b/);
	});

	it('passes --update to the script for Deno, after the file', async () => {
		expect(await run('deno', ['-u'])).toMatch(/foo\.test\.ts -- --update$/);
	});

	it('does not let Playwright read the file as the mode of -u', async () => {
		expect(await run('playwright', ['-u'])).not.toMatch(/-u \S*foo\.test/);
	});

	it.each([
		['jest', '--coverage --collectCoverageFrom **/foo.ts'],
		['vitest', '--coverage --coverage.include **/foo.ts'],
		['rstest', '--coverage --coverage.include **/foo.ts'],
		['node-test', '--test-coverage-include **/foo.ts'],
	] as const)(
		'limits the coverage of %s to the current file',
		async (framework, args) => {
			expect(await run(framework, ['--coverage'], true)).toContain(args);
		},
	);

	it.each([
		['bun', ['--coverage'], true],
		['deno', ['--coverage'], true],
		['playwright', ['--coverage'], true],
		['playwright', ['--coverage'], false],
		['playwright', ['--watch'], false],
	] as const)(
		'warns instead of running %s with %s (current file: %s)',
		async (framework, options, currentFile) => {
			expect(await run(framework, [...options], currentFile)).toBeUndefined();
			expect(warning).toHaveBeenCalledWith(
				expect.stringMatching(/does not support/),
			);
		},
	);

	it('translates and checks the actions of a whole file too', async () => {
		useFramework('playwright');
		const runner = new TestRunner(new TestRunnerConfig());
		await runner.runCurrentFile(['--watch']);
		expect(sent).toEqual([]);
		expect(warning).toHaveBeenCalledTimes(1);
	});

	it('passes run options of the user on as they are', async () => {
		settings['jestrunner.playwrightRunOptions'] = ['--watch'];
		expect(await run('playwright', [])).toContain('--watch');
		sent = [];
		settings['jestrunner.nodeTestRunOptions'] = ['-u'];
		expect(await run('node-test', [])).toContain(' -u ');
	});
});

describe('Update Snapshots in the Test Explorer', () => {
	const build = (framework: TestFrameworkName) => {
		useFramework(framework);
		const controller = new TestController('c', 'c');
		const files = [FILE, '/workspace/src/bar.test.ts'];
		const tests = new Map(
			files.map((file) => [
				file,
				[new TestItem(`${file}:it:1:works`, 'works', Uri.file(file))],
			]),
		);
		return buildTestArgs(
			files,
			tests as any,
			framework,
			['-u'],
			false,
			new TestRunnerConfig(),
			controller as any,
		).map((arg) => arg.replace(/^['"]|['"]$/g, ''));
	};

	it('uses --test-update-snapshots for node:test', () => {
		const args = build('node-test');
		expect(args).toContain('--test-update-snapshots');
		expect(args).not.toContain('-u');
	});

	it('passes --update after the files for Deno', () => {
		expect(build('deno').slice(-3)).toEqual([
			expect.stringContaining('bar.test.ts'),
			'--',
			'--update',
		]);
	});

	it('runs every Playwright file, none of them as the mode of -u', () => {
		const args = build('playwright');
		expect(args.filter((arg) => arg.endsWith('.test.ts'))).toHaveLength(2);
		expect(args[args.indexOf('-u') + 1] ?? '').not.toContain('.test.ts');
	});
});

describe('CodeLens', () => {
	const titles = async (framework: TestFrameworkName) => {
		useFramework(framework);
		jest.spyOn(testFileCache, 'isTestFile').mockReturnValue(true);
		const document = new Document(new Uri(FILE));
		document.fileName = FILE;
		jest.spyOn(parser, 'parseTestFile').mockReturnValue({
			root: {
				children: [
					{
						type: 'it',
						name: 'works',
						start: { line: 1, column: 0 },
						end: { line: 1, column: 9 },
					},
				],
			},
		} as any);
		const lenses = await new TestRunnerCodeLensProvider(() => [
			'run',
			'debug',
			'watch',
			'coverage',
			'current-test-coverage',
		]).provideCodeLenses(document as any);
		return lenses.map((lens) => lens.command?.command);
	};

	it('leaves out the actions the framework does not support', async () => {
		expect(await titles('playwright')).toEqual([
			'extension.runJest',
			'extension.debugJest',
		]);
		expect(await titles('bun')).not.toContain(
			'extension.runJestCurrentTestCoverage',
		);
		expect(await titles('jest')).toHaveLength(5);
	});
});

describe('enableESM', () => {
	const original = process.env.NODE_OPTIONS;
	beforeEach(() => {
		settings['jestrunner.enableESM'] = true;
	});
	afterEach(() => {
		if (original === undefined) delete process.env.NODE_OPTIONS;
		else process.env.NODE_OPTIONS = original;
	});

	const nodeOptions = (framework?: TestFrameworkName) =>
		new TestRunnerConfig().getEnvironmentForRun(framework, undefined)
			?.NODE_OPTIONS;

	it('keeps the NODE_OPTIONS that are already set', () => {
		process.env.NODE_OPTIONS = '--max-old-space-size=8192';
		expect(nodeOptions('jest')).toBe(
			'--max-old-space-size=8192 --experimental-vm-modules',
		);
	});

	it('does not add the flag twice', () => {
		process.env.NODE_OPTIONS = '--experimental-vm-modules --no-warnings';
		expect(nodeOptions('jest')).toBe('--experimental-vm-modules --no-warnings');
	});

	it('keeps them in debug sessions too', () => {
		process.env.NODE_OPTIONS = '--no-warnings';
		useFramework('jest');
		expect(
			new TestRunnerConfig().getDebugConfiguration(FILE).env?.NODE_OPTIONS,
		).toBe('--no-warnings --experimental-vm-modules');
	});

	it.each([
		'vitest',
		'node-test',
		'bun',
		'deno',
		'playwright',
		'rstest',
	] as const)('leaves the environment of %s alone', (framework) =>
		expect(nodeOptions(framework)).toBeUndefined(),
	);

	it('applies to files without a detected framework, which run with Jest', () =>
		expect(nodeOptions(undefined)).toContain('--experimental-vm-modules'));
});
