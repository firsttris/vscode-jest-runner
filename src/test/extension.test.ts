import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { activate } from '../extension';
import { JestTestController } from '../TestController';
import { TestRunnerConfig } from '../testRunnerConfig';
import {
	EventEmitter,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

jest.mock('vscode', () => ({
	...jest.requireActual('./__mocks__/vscode'),
	languages: { registerCodeLensProvider: jest.fn() },
}));

type Listener = (event: any) => void;

/** A file system watcher whose events the test fires itself. */
class FakeWatcher {
	private readonly change = new EventEmitter<Uri>();
	private readonly create = new EventEmitter<Uri>();
	private readonly remove = new EventEmitter<Uri>();
	onDidChange = this.change.event;
	onDidCreate = this.create.event;
	onDidDelete = this.remove.event;
	dispose = jest.fn();

	constructor(readonly pattern: string) {}

	fireChange = (file: string) => this.change.fire(Uri.file(file));
	fireCreate = (file: string) => this.create.fire(Uri.file(file));
}

const SOURCE_PATTERN = new TestRunnerConfig().getAllPotentialSourceFiles();

let root: string;
let settings: Record<string, unknown>;
let watchers: FakeWatcher[];
let activeDocument: { uri: Uri; fileName: string; getText: () => string };
let commandHandlers: Map<string, (...args: any[]) => unknown>;
let context: { subscriptions: Array<{ dispose(): unknown }> };
let changeSettings: EventEmitter<any>;
let saveDocument: EventEmitter<any>;
let changeEditor: EventEmitter<any>;

const write = (relativePath: string, content: string) => {
	const file = path.join(root, relativePath);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
	return file;
};

const openInEditor = (file: string) => {
	activeDocument = {
		uri: Uri.file(file),
		fileName: file,
		getText: () => fs.readFileSync(file, 'utf8'),
	};
	(vscode.workspace as any).textDocuments = [activeDocument];
};

const start = () => activate(context as any);

const setSetting = (key: string, value: unknown) => {
	settings[key] = value;
	changeSettings.fire({
		affectsConfiguration: (section: string) => section === 'jestrunner',
	});
};

const configWatcher = () => {
	const found = watchers.filter((w) => w.pattern.startsWith('**/{'));
	expect(found).toHaveLength(1);
	return found[0];
};

const sourceWatcher = () => {
	const found = watchers.filter((w) => w.pattern === SOURCE_PATTERN);
	expect(found).toHaveLength(1);
	return found[0];
};

const isTestFileContext = () =>
	(vscode.commands.executeCommand as jest.Mock).mock.calls
		.filter(([, key]) => key === 'jestrunner.isTestFile')
		.at(-1)?.[2];

const lensProvider = () =>
	(vscode.languages.registerCodeLensProvider as jest.Mock).mock.calls[0][1];

const lensTitles = async () =>
	(await lensProvider().provideCodeLenses(activeDocument)).map(
		(lens: vscode.CodeLens) => lens.command?.title,
	);

const framework = (file: string) =>
	new TestRunnerConfig().getTestFramework(file);

beforeEach(() => {
	cacheManager.invalidateAll();
	root = fs.realpathSync.native(
		fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-extension-')),
	);
	// The default VS Code reads from package.json
	settings = { 'jestrunner.codeLens': ['run', 'debug'] };
	watchers = [];
	commandHandlers = new Map();
	context = { subscriptions: [] };
	changeSettings = new EventEmitter();
	saveDocument = new EventEmitter();
	changeEditor = new EventEmitter();

	const { workspace, window, commands } = vscode as any;
	workspace.workspaceFolders = [new WorkspaceFolder(Uri.file(root))];
	workspace.onDidChangeConfiguration = changeSettings.event;
	workspace.onDidSaveTextDocument = saveDocument.event;
	workspace.onDidOpenTextDocument = () => ({ dispose: jest.fn() });
	workspace.createFileSystemWatcher = (pattern: string) => {
		const watcher = new FakeWatcher(pattern);
		watchers.push(watcher);
		return watcher;
	};
	workspace.findFiles = jest.fn().mockResolvedValue([]);
	window.onDidChangeActiveTextEditor = changeEditor.event;
	commands.registerCommand = (
		id: string,
		handler: (...args: any[]) => unknown,
	) => {
		commandHandlers.set(id, handler);
		return { dispose: jest.fn() };
	};
	(vscode.languages.registerCodeLensProvider as jest.Mock)
		.mockReset()
		.mockReturnValue({ dispose: jest.fn() });
	jest.spyOn(commands, 'executeCommand').mockResolvedValue(undefined);
	jest
		.spyOn(workspace, 'getWorkspaceFolder')
		.mockImplementation(() => workspace.workspaceFolders[0]);
	jest.spyOn(workspace, 'getConfiguration').mockImplementation(((
		section?: string,
	) => {
		const all = new WorkspaceConfiguration(settings as any);
		return section
			? {
					get: (key: string, fallback?: unknown) =>
						all.get(`${section}.${key}` as any, fallback),
				}
			: all;
	}) as Listener);
	jest
		.spyOn(window, 'activeTextEditor', 'get')
		.mockImplementation(() => activeDocument && { document: activeDocument });
});

afterEach(() => {
	for (const subscription of context.subscriptions) subscription.dispose();
	jest.restoreAllMocks();
	(vscode.workspace as any).textDocuments = [];
	(vscode.workspace as any).workspaceFolders = undefined;
	fs.rmSync(root, { recursive: true, force: true });
});

const setUpJestProject = () => {
	write('package.json', '{"devDependencies":{"jest":"*"}}');
	openInEditor(write('a.test.js', "it('works', () => {});\n"));
};

describe('activation', () => {
	it('registers every command contributed in package.json', () => {
		setUpJestProject();
		start();

		const contributed = JSON.parse(
			fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'),
		).contributes.commands.map(({ command }: { command: string }) => command);
		expect([...commandHandlers.keys()]).toEqual(
			expect.arrayContaining(contributed),
		);
	});

	it('sets the context for the editor menu, also when the editor changes', () => {
		setUpJestProject();
		start();
		expect(isTestFileContext()).toBe(true);

		openInEditor(write('a.js', ''));
		changeEditor.fire(undefined);
		expect(isTestFileContext()).toBe(false);
	});

	it('shows an error when a command fails', async () => {
		setUpJestProject();
		start();
		const execute = vscode.commands.executeCommand as jest.Mock;
		const showError = jest.spyOn(vscode.window, 'showErrorMessage');
		(vscode.window as any).showQuickPick = jest
			.fn()
			.mockResolvedValue({ command: 'broken', arguments: [] });
		execute.mockRejectedValue(new Error('no such command'));

		await commandHandlers.get('extension.showCodeLensMenu')?.([]);

		expect(showError).toHaveBeenCalledWith(
			'Jest Runner (showCodeLensMenu): no such command',
		);
	});
});

describe('detection without the Test Explorer', () => {
	it('notices a framework that is installed later', async () => {
		write('package.json', '{}');
		openInEditor(write('a.test.js', "it('works', () => {});\n"));
		start();
		const refreshed = jest.fn();
		lensProvider().onDidChangeCodeLenses(refreshed);
		expect(isTestFileContext()).toBe(false);
		expect(await lensTitles()).toEqual([]);

		configWatcher().fireChange(
			write('package.json', '{"devDependencies":{"jest":"*"}}'),
		);

		expect(isTestFileContext()).toBe(true);
		expect(refreshed).toHaveBeenCalledTimes(1);
		expect(await lensTitles()).toEqual(['Run', 'Debug']);
	});

	it('notices a changed import when the file is saved', () => {
		setUpJestProject();
		start();
		const refreshed = jest.fn();
		lensProvider().onDidChangeCodeLenses(refreshed);
		const file = activeDocument.fileName;
		expect(framework(file)).toBe('jest');

		write('a.test.js', "import { it } from 'node:test';\nit('a', () => {});\n");
		saveDocument.fire(activeDocument);

		expect(framework(file)).toBe('node-test');
		expect(refreshed).toHaveBeenCalledTimes(1);
	});

	it('notices a changed import when the file changes on disk', () => {
		setUpJestProject();
		start();
		const file = activeDocument.fileName;

		write('a.test.js', "import { it } from 'bun:test';\nit('a', () => {});\n");
		sourceWatcher().fireChange(file);

		expect(framework(file)).toBe('bun');
	});

	it('keeps everything cached when an unrelated file changes', () => {
		setUpJestProject();
		start();
		const refreshed = jest.fn();
		lensProvider().onDidChangeCodeLenses(refreshed);
		const invalidate = jest.spyOn(cacheManager, 'invalidate');
		const invalidateAll = jest.spyOn(cacheManager, 'invalidateAll');

		sourceWatcher().fireChange(write('dist/bundle.js', ''));
		sourceWatcher().fireCreate(write('dist/other.js', ''));
		configWatcher().fireCreate(write('node_modules/lodash/package.json', '{}'));

		expect(invalidate).not.toHaveBeenCalled();
		expect(invalidateAll).not.toHaveBeenCalled();
		expect(refreshed).not.toHaveBeenCalled();
	});
});

describe('with the Test Explorer', () => {
	const discoveries = () =>
		(vscode.workspace.findFiles as jest.Mock).mock.calls.length;
	const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

	it('shares the watchers and discovers once per config change', async () => {
		setUpJestProject();
		settings['jestrunner.enableTestExplorer'] = true;
		start();
		sourceWatcher();

		configWatcher().fireChange(path.join(root, 'package.json'));
		await settle();

		expect(discoveries()).toBe(1);
	});

	it('follows the setting and keeps detection running when switched off', async () => {
		setUpJestProject();
		const dispose = jest.spyOn(JestTestController.prototype, 'dispose');
		start();
		setSetting('jestrunner.enableTestExplorer', true);
		expect(vscode.tests.createTestController).toHaveBeenCalled();
		sourceWatcher();

		setSetting('jestrunner.enableTestExplorer', false);
		await settle();
		expect(dispose).toHaveBeenCalledTimes(1);
		const before = discoveries();

		const file = activeDocument.fileName;
		write('a.test.js', "import { it } from 'node:test';\nit('a', () => {});\n");
		sourceWatcher().fireChange(file);
		configWatcher().fireChange(path.join(root, 'package.json'));
		await settle();

		expect(framework(file)).toBe('node-test');
		expect(sourceWatcher().dispose).not.toHaveBeenCalled();
		expect(discoveries()).toBe(before);
	});
});

describe('CodeLens settings', () => {
	it('apply without a reload', async () => {
		setUpJestProject();
		settings['jestrunner.enableCodeLens'] = false;
		settings['jestrunner.codeLens'] = ['run'];
		start();
		const refreshed = jest.fn();
		lensProvider().onDidChangeCodeLenses(refreshed);
		expect(await lensTitles()).toEqual([]);

		setSetting('jestrunner.enableCodeLens', true);
		expect(refreshed).toHaveBeenCalledTimes(1);
		expect(await lensTitles()).toEqual(['Run']);

		setSetting('jestrunner.codeLens', ['debug', 'watch']);
		expect(await lensTitles()).toEqual(['Debug', 'Run --watch']);

		setSetting('jestrunner.enableCodeLens', false);
		expect(await lensTitles()).toEqual([]);
	});
});
