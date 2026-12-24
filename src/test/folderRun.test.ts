import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { TestRunner } from '../testRunner';
import { TestRunnerConfig } from '../testRunnerConfig';
import * as Logger from '../utils/Logger';
import { normalizePath } from '../utils/PathUtils';
import {
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

let root: string;
let settings: Record<string, unknown>;

const write = (relativePath: string, content: string) => {
	const file = path.join(root, relativePath);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content);
};

beforeEach(() => {
	cacheManager.invalidateAll();
	root = fs.realpathSync.native(
		fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-folder-')),
	);
	settings = {};
	jest
		.spyOn(vscode.workspace, 'getConfiguration')
		.mockImplementation(() => new WorkspaceConfiguration(settings) as any);
	jest
		.spyOn(vscode.workspace, 'getWorkspaceFolder')
		.mockImplementation(() => new WorkspaceFolder(Uri.file(root)) as any);

	// Jest at the root, Vitest in packages/web
	write('package.json', '{"devDependencies":{"jest":"*"}}');
	write('jest.config.js', 'module.exports = {};');
	write('packages/web/package.json', '{"devDependencies":{"vitest":"*"}}');
	write('packages/web/vitest.config.ts', 'export default { test: {} };');
	write('packages/web/src/a.test.ts', "it('a', () => {});");
});

afterEach(() => {
	jest.restoreAllMocks();
	fs.rmSync(root, { recursive: true, force: true });
});

describe('running a folder', () => {
	it.each([
		['packages/web', 'vitest', 'packages/web'],
		['packages/web/src', 'vitest', 'packages/web'],
		['packages', 'jest', ''],
		['', 'jest', ''],
	])(
		'uses the framework of "%s" itself: %s in "%s"',
		(folder, framework, cwd) => {
			const config = new TestRunnerConfig();
			const target = path.join(root, folder);
			const expectedCwd = normalizePath(path.join(root, cwd));

			expect(config.getTestFramework(target)).toBe(framework);
			expect(config.getTestCommand(target)).toContain(framework);
			expect(normalizePath(config.getCwd(target))).toBe(expectedCwd);
			expect(normalizePath(config.getTestRunCwd(target))).toBe(expectedCwd);
		},
	);

	it('runs a package without its own framework from its own folder', () => {
		write('package.json', '{}');
		fs.rmSync(path.join(root, 'jest.config.js'));
		write('packages/plain/package.json', '{"name":"plain"}');
		const folder = path.join(root, 'packages/plain');

		expect(normalizePath(new TestRunnerConfig().getTestRunCwd(folder))).toBe(
			normalizePath(folder),
		);
	});

	it('finds the workspace root by its config alone', () => {
		write('package.json', '{}');
		fs.rmSync(path.join(root, 'jest.config.js'));
		write('vitest.config.ts', 'export default { test: {} };');

		expect(new TestRunnerConfig().getTestFramework(root)).toBe('vitest');
	});

	it('runs it in the terminal with its own framework, directory and config', async () => {
		settings['jestrunner.useNearestConfig'] = true;
		const createTerminal = jest.spyOn(vscode.window, 'createTerminal');
		const runner = new TestRunner(new TestRunnerConfig());

		await runner.runTestsOnPath(path.join(root, 'packages/web'));

		expect(createTerminal).toHaveBeenCalledWith(
			expect.objectContaining({
				name: 'vitest',
				cwd: normalizePath(path.join(root, 'packages/web')),
			}),
		);
		const [command] =
			createTerminal.mock.results[0].value.sendText.mock.calls[0];
		expect(command).toMatch(/vitest.* run /);
		expect(command).toContain('packages/web/vitest.config.ts');
	});

	it('debugs it with its own framework', () => {
		const debugConfig = new TestRunnerConfig().getDebugConfiguration(
			path.join(root, 'packages/web'),
		);

		expect(debugConfig.name).toMatch(/vitest/i);
		expect(normalizePath(debugConfig.cwd)).toBe(
			normalizePath(path.join(root, 'packages/web')),
		);
	});

	it('does not read the folder as a file', () => {
		const logError = jest.spyOn(Logger, 'logError');

		new TestRunnerConfig().getTestFramework(path.join(root, 'packages/web'));

		expect(logError).not.toHaveBeenCalled();
	});

	it('does not let test patterns, which no folder matches, pick the framework', () => {
		write('jest.config.js', "module.exports = { testMatch: ['**/*.it.js'] };");
		write('vitest.config.ts', 'export default { test: {} };');

		// Jest wins where both are configured, as for a file no pattern decides
		expect(new TestRunnerConfig().getTestFramework(root)).toBe('jest');
	});
});
