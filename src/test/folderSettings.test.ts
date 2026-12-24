import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { TestRunnerCodeLensProvider } from '../TestRunnerCodeLensProvider';
import { TestConfigWatcher } from '../testController/TestConfigWatcher';
import { TestRunExecutor } from '../testController/TestRunExecutor';
import { testFileCache } from '../testDetection/testFileCache';
import { findTestFiles } from '../testDiscovery';
import { TestRunner } from '../testRunner';
import { TestRunnerConfig } from '../testRunnerConfig';
import {
	TestController,
	TestRun,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

const { contributes } = JSON.parse(
	fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'),
);
const properties: Record<string, { scope?: string }> = Object.assign(
	{},
	...[contributes.configuration]
		.flat()
		.map((section: { properties: object }) => section.properties),
);

/** Two workspace folders, each with its own settings. */
let root: string;
let settings: Record<string, Record<string, unknown>>;
/** Folder settings that were read without saying for which file. */
let readWithoutFile: string[];

const inRoot = (...parts: string[]) => path.join(root, ...parts);

const folderOf = (fsPath: string) =>
	['one', 'two'].find(
		(name) =>
			fsPath === inRoot(name) || fsPath.startsWith(inRoot(name) + path.sep),
	);

const write = (relativePath: string, content: string) => {
	const file = inRoot(relativePath);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
	return file;
};

/** Reads like VS Code: from the folder of `scope`, else from the window. */
const getConfiguration = (section?: string, scope?: Uri) => {
	const folder = scope && folderOf(scope.fsPath);
	const values = new WorkspaceConfiguration({
		...settings.window,
		...(folder ? settings[folder] : {}),
	} as any);
	return {
		get: (key: string, fallback?: unknown) => {
			const id = section ? `${section}.${key}` : key;
			if (!scope && properties[id]?.scope !== 'window') {
				readWithoutFile.push(id);
			}
			return values.get(id as any, fallback);
		},
	};
};

beforeEach(() => {
	cacheManager.invalidateAll();
	root = fs.realpathSync.native(
		fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-folders-')),
	);
	settings = { window: {}, one: {}, two: {} };
	readWithoutFile = [];
	for (const name of ['one', 'two']) {
		write(`${name}/package.json`, '{"devDependencies":{"jest":"*"}}');
		write(`${name}/jest.config.js`, 'module.exports = {};');
		write(`${name}/a.test.js`, "it('a', () => {});\n");
	}

	const { workspace } = vscode as any;
	workspace.workspaceFolders = ['one', 'two'].map(
		(name) => new WorkspaceFolder(Uri.file(inRoot(name))),
	);
	jest
		.spyOn(workspace, 'getConfiguration')
		.mockImplementation(getConfiguration as any);
	jest.spyOn(workspace, 'getWorkspaceFolder').mockImplementation(((
		uri: Uri,
	) => {
		const name = folderOf(uri.fsPath);
		return name ? new WorkspaceFolder(Uri.file(inRoot(name))) : undefined;
	}) as any);
});

afterEach(() => {
	jest.restoreAllMocks();
	(vscode.workspace as any).workspaceFolders = undefined;
	fs.rmSync(root, { recursive: true, force: true });
	expect(readWithoutFile).toEqual([]);
});

const one = () => inRoot('one/a.test.js');
const two = () => inRoot('two/a.test.js');

it.each([
	['jest', '', 'jest'],
	['vitest', "import { it } from 'vitest';\n", 'vitest'],
	['rstest', "import { it } from '@rstest/core';\n", 'rstest'],
	['nodeTest', "import { it } from 'node:test';\n", 'node-test'],
	['playwright', "import { it } from '@playwright/test';\n", 'playwright'],
])(
	'uses the %s command and options of the folder of the file',
	(prefix, header, framework) => {
		const optionPrefix = prefix === 'jest' ? '' : prefix;
		const key = (name: string) =>
			`jestrunner.${optionPrefix ? optionPrefix + name[0].toUpperCase() + name.slice(1) : name}`;
		for (const name of ['one', 'two']) {
			if (framework === 'vitest') {
				fs.rmSync(inRoot(name, 'jest.config.js'));
				write(`${name}/package.json`, '{"devDependencies":{"vitest":"*"}}');
			}
			write(`${name}/a.test.js`, `${header}it('a', () => {});\n`);
			settings[name] = {
				[`jestrunner.${prefix}Command`]: `run-${name}`,
				[key('runOptions')]: [`--run-${name}`],
				[key('debugOptions')]: { args: [`--debug-${name}`] },
			};
		}
		const config = new TestRunnerConfig();

		for (const [name, file, other] of [
			['one', one(), 'two'],
			['two', two(), 'one'],
		]) {
			expect(config.getTestFramework(file)).toBe(framework);
			expect(config.getTestCommand(file)).toBe(`run-${name}`);
			const args = config.buildTestArgs(file, 'a', true);
			expect(args).toContain(`--run-${name}`);
			expect(args).not.toContain(`--run-${other}`);

			const debugConfig = JSON.stringify(
				config.getDebugConfiguration(file, 'a'),
			);
			expect(debugConfig).toContain(`run-${name}`);
			expect(debugConfig).toContain(`--debug-${name}`);
			expect(debugConfig).not.toContain(`-${other}`);
		}
	},
);

it('uses the config, directory and environment of the folder of the file', () => {
	write('one/configs/a.config.js', 'module.exports = {};');
	settings.one = {
		'jestrunner.projectPath': 'configs',
		'jestrunner.configPath': 'a.config.js',
		'jestrunner.enableESM': true,
	};
	const config = new TestRunnerConfig();

	expect(config.getJestConfigPath(one())).toContain('one/configs/a.config.js');
	expect(config.getJestConfigPath(two())).toBe('');
	expect(path.resolve(config.getTestRunCwd(one()))).toBe(inRoot('one/configs'));
	expect(path.resolve(config.getTestRunCwd(two()))).toBe(inRoot('two'));
	expect(config.getEnvironmentForRun('jest', one())).toBeDefined();
	expect(config.getEnvironmentForRun('jest', two())).toBeUndefined();
});

it('detects tests by the patterns of the folder of the file', () => {
	const files = ['one', 'two'].map((name) =>
		write(`${name}/check.js`, "it('a', () => {});\n"),
	);
	settings.one['jestrunner.defaultTestPatterns'] = ['**/check.js'];

	expect(files.map((file) => testFileCache.isTestFile(file))).toEqual([
		true,
		false,
	]);
});

it('ignores framework configs and Playwright only in the folder that says so', () => {
	for (const name of ['one', 'two']) {
		write(
			`${name}/jest.config.js`,
			"module.exports = { testMatch: ['**/*.check.js'] };",
		);
		write(`${name}/e2e.test.js`, "import { test } from '@playwright/test';\n");
	}
	settings.one = {
		'jestrunner.disableFrameworkConfig': true,
		'jestrunner.disablePlaywright': true,
	};
	const config = new TestRunnerConfig();

	expect(testFileCache.isTestFile(one())).toBe(true);
	expect(testFileCache.isTestFile(two())).toBe(false);
	expect(config.getTestFramework(inRoot('one/e2e.test.js'))).toBeUndefined();
	expect(config.getTestFramework(inRoot('two/e2e.test.js'))).toBe('playwright');
});

it('uses the window settings for a file outside every folder', () => {
	settings.window['jestrunner.jestCommand'] = 'run-window';
	settings.one['jestrunner.jestCommand'] = 'run-one';

	expect(
		new TestRunnerConfig().getTestCommand(write('outside/a.test.js', '')),
	).toBe('run-window');
});

it('searches each folder in its own projectPath', async () => {
	settings.one['jestrunner.projectPath'] = 'packages/app';
	const findFiles = jest.fn().mockResolvedValue([]);
	(vscode.workspace as any).findFiles = findFiles;
	const config = new TestRunnerConfig();

	await findTestFiles(inRoot('one'), config);
	await findTestFiles(inRoot('two'), config);

	expect(findFiles.mock.calls.map(([{ base }]) => base.fsPath ?? base)).toEqual(
		[inRoot('one/packages/app'), inRoot('two')],
	);
});

it('watches the custom configs of each folder', () => {
	settings.one['jestrunner.configPath'] = 'one.config.js';
	settings.two = {
		'jestrunner.vitestConfigPath': 'two.config.js',
		'jestrunner.projectPath': 'app',
	};
	const createFileSystemWatcher = jest.fn((_: string) => ({
		onDidChange: jest.fn(),
		onDidCreate: jest.fn(),
		onDidDelete: jest.fn(),
		dispose: jest.fn(),
	}));
	(vscode.workspace as any).createFileSystemWatcher = createFileSystemWatcher;

	new TestConfigWatcher();

	expect(createFileSystemWatcher.mock.calls.flat().slice(1)).toEqual([
		inRoot('one/one.config.js'),
		inRoot('two/app/two.config.js'),
	]);
});

it('shows the CodeLens actions of the folder of the file', async () => {
	settings.window['jestrunner.codeLens'] = ['run', 'debug'];
	settings.one['jestrunner.codeLens'] = ['watch'];
	const config = new TestRunnerConfig();
	const provider = new TestRunnerCodeLensProvider((filePath) =>
		config.getCodeLensOptions(filePath),
	);
	const titles = async (file: string) =>
		(
			await provider.provideCodeLenses({
				uri: Uri.file(file),
				fileName: file,
				getText: () => fs.readFileSync(file, 'utf8'),
			} as any)
		).map((lens) => lens.command?.title);

	expect(await titles(one())).toEqual(['Run --watch']);
	expect(await titles(two())).toEqual(['Run', 'Debug']);
	settings.two['jestrunner.enableCodeLens'] = false;
	expect(await titles(two())).toEqual([]);
	expect(await titles(one())).toEqual(['Run --watch']);
});

it('changes the directory in the terminal only where the folder asks for it', async () => {
	settings.one['jestrunner.changeDirectoryToWorkspaceRoot'] = false;
	const createTerminal = jest.spyOn(vscode.window, 'createTerminal');
	const runner = new TestRunner(new TestRunnerConfig());

	await runner.runTestsOnPath(one());
	await runner.runTestsOnPath(two());

	expect(
		createTerminal.mock.calls.map(([options]) => (options as any).cwd),
	).toEqual([undefined, expect.stringContaining('two')]);
});

it('runs each folder in its own process with its own settings', async () => {
	// Both folders print their options, so the real processes show them.
	const printer = write(
		'print.js',
		'console.log(process.argv.slice(2).join(" "), "ESM:" + (process.env.NODE_OPTIONS ?? "").includes("vm-modules"));',
	);
	for (const name of ['one', 'two']) {
		settings[name] = {
			'jestrunner.jestCommand': `node ${JSON.stringify(printer)} ${name}`,
			'jestrunner.runOptions': [`--of-${name}`],
			'jestrunner.enableESM': name === 'one',
		};
	}
	const controller = new TestController('t', 't');
	const run = new TestRun();
	controller.createTestRun.mockReturnValue(run);
	const include = [one(), two()].map((file) => {
		const item = controller.createTestItem(file, 'a.test.js', Uri.file(file));
		item.children.add(
			controller.createTestItem(`${file}:it:1:a`, 'a', Uri.file(file)),
		);
		return item;
	});

	await new TestRunExecutor(
		controller as any,
		new TestRunnerConfig(),
		{} as any,
	).runHandler(
		{ include, exclude: [] } as any,
		{
			isCancellationRequested: false,
			onCancellationRequested: () => ({ dispose: jest.fn() }),
		} as any,
	);

	const lines = run.appendOutput.mock.calls
		.map(([text]: [string]) => text)
		.join('')
		.trim()
		.split('\r\n');
	expect(lines).toHaveLength(2);
	expect(lines[0]).toMatch(/^one .*one.*--of-one.* ESM:true$/);
	expect(lines[1]).toMatch(/^two .*two.*--of-two.* ESM:false$/);
});

it('leaves only settings of the window itself at window scope', () => {
	const windowSettings = Object.keys(properties).filter(
		(key) => properties[key].scope !== 'resource',
	);

	expect(windowSettings.sort()).toEqual([
		'jestrunner.enableDebugLogs',
		'jestrunner.enableTestExplorer',
		'jestrunner.maxBufferSize',
		'jestrunner.preserveEditorFocus',
		'jestrunner.testExplorerGrouping',
	]);
});

it('watches nothing for a config path set to null', () => {
	settings.one = { 'jestrunner.configPath': null };

	expect(() => new TestConfigWatcher()).not.toThrow();
});
