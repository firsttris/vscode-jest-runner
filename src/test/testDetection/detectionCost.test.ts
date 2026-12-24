import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../../cache/CacheManager';
import { testFileCache } from '../../testDetection/testFileCache';
import { getTestFrameworkForFile } from '../../testDetection/testFileDetection';
import {
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from '../__mocks__/vscode';

describe('cost of classifying files', () => {
	let root: string;

	const write = (relativePath: string, content = '') => {
		const file = path.join(root, relativePath);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, content);
		return file;
	};
	const count = (name: 'existsSync' | 'readFileSync', action: () => void) => {
		const spy = jest.spyOn(fs, name);
		action();
		const paths = spy.mock.calls.map(([file]) => String(file));
		spy.mockRestore();
		return paths;
	};

	beforeEach(() => {
		cacheManager.invalidateAll();
		root = fs.realpathSync(
			fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-cost-')),
		);
		jest
			.spyOn(vscode.workspace, 'getConfiguration')
			.mockImplementation(() => new WorkspaceConfiguration({}) as any);
		jest
			.spyOn(vscode.workspace, 'getWorkspaceFolder')
			.mockImplementation(() => new WorkspaceFolder(Uri.file(root)) as any);
		write('jest.config.js', 'module.exports = { testMatch: ["**/*.unit.ts"] }');
	});

	afterEach(() => {
		jest.restoreAllMocks();
		fs.rmSync(root, { recursive: true, force: true });
	});

	it('does not read files whose name matches no pattern', () => {
		const source = write('src/cart.ts', 'export const cart = 1;');

		const read = count('readFileSync', () => {
			expect(testFileCache.isTestFile(source)).toBe(false);
		});

		expect(read).not.toContain(source);
	});

	it('looks the config up once per directory', () => {
		const files = ['a', 'b', 'c'].map((n) => write(`src/lib/${n}.unit.ts`));
		testFileCache.isTestFile(files[0]);

		const looked = files.slice(1).map((file) =>
			count('existsSync', () => {
				expect(testFileCache.isTestFile(file)).toBe(true);
			}),
		);

		// Only the files themselves, before their imports are read.
		expect(looked).toEqual([[files[1]], [files[2]]]);
	});

	it.each([
		['a node:test file', "import { it } from 'node:test';", 'node-test'],
		['a Bun file', "import { it } from 'bun:test';", 'bun'],
		[
			'a Playwright file',
			"import { test } from '@playwright/test';",
			'playwright',
		],
	])('still finds %s whose name Jest does not match', (_, content, name) => {
		const file = write('src/other.test.ts', content);

		expect(testFileCache.isTestFile(file)).toBe(true);
		expect(getTestFrameworkForFile(file)).toBe(name);
	});

	it('matches a Playwright file against its own config', () => {
		write(
			'playwright.config.ts',
			"export default { testMatch: '**/*.flow.ts' };",
		);
		const content = "import { test } from '@playwright/test';";

		expect(testFileCache.isTestFile(write('src/a.flow.ts', content))).toBe(
			true,
		);
		expect(testFileCache.isTestFile(write('src/a.flow.ts.ts', content))).toBe(
			false,
		);
	});

	it('sees a created config after the caches were invalidated', () => {
		const file = write('packages/web/cart.check.ts');
		expect(testFileCache.isTestFile(file)).toBe(false);

		write(
			'packages/web/vitest.config.ts',
			"export default { test: { include: ['**/*.check.ts'] } };",
		);
		testFileCache.invalidate();

		expect(testFileCache.isTestFile(file)).toBe(true);
		expect(getTestFrameworkForFile(file)).toBe('vitest');
	});
});
