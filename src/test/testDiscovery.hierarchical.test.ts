import { resolve } from 'node:path';
import * as vscode from 'vscode';
import * as parser from '../parser';
import { findTestFiles, parseUnparsedFiles } from '../testDiscovery';
import type { TestRunnerConfig } from '../testRunnerConfig';
import { discoverTests } from '../testTree';
import { TestItem } from './__mocks__/vscode';

// Mock vscode
const mockCreateTestItem = jest.fn();
const mockTestController = {
	items: {
		add: jest.fn(),
		get: jest.fn(),
		replace: jest.fn(),
	},
	createTestItem: mockCreateTestItem,
} as unknown as vscode.TestController;

const mockWorkspaceFolder = {
	uri: { fsPath: '/root' },
	name: 'root',
	index: 0,
} as vscode.WorkspaceFolder;

const mockJestConfig = {
	getAllPotentialSourceFiles: () => '**/*.test.ts',
} as TestRunnerConfig;

jest.mock('../parser', () => ({
	parseTestFile: jest.fn(),
}));

jest.mock('../testDetection/testFileCache', () => ({
	testFileCache: {
		isTestFile: jest.fn().mockReturnValue(true),
	},
}));

describe('discoverTests - hierarchical', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		(mockCreateTestItem as jest.Mock).mockImplementation((id, label, uri) => ({
			id,
			label,
			uri,
			children: {
				add: jest.fn(),
				get: jest.fn(),
			},
		}));
	});

	it('should create a directory hierarchy for test files', async () => {
		// Mock findFiles to return a deep file
		vscode.workspace.findFiles = jest
			.fn()
			.mockResolvedValue([
				{ fsPath: '/root/packages/pkgA/src/components/button.test.ts' },
			]);

		await discoverTests(
			mockWorkspaceFolder,
			mockTestController,
			mockJestConfig,
		);

		// Expect 'packages' folder to be created
		expect(mockCreateTestItem).toHaveBeenCalledWith(
			expect.stringContaining('packages'),
			'packages',
			expect.anything(),
		);

		// Expect 'pkgA' folder
		expect(mockCreateTestItem).toHaveBeenCalledWith(
			expect.stringContaining('pkgA'),
			'pkgA',
			expect.anything(),
		);

		// Expect 'src' folder
		expect(mockCreateTestItem).toHaveBeenCalledWith(
			expect.stringContaining('src'),
			'src',
			expect.anything(),
		);

		// Expect 'components' folder
		expect(mockCreateTestItem).toHaveBeenCalledWith(
			expect.stringContaining('components'),
			'components',
			expect.anything(),
		);

		// Expect file item
		expect(mockCreateTestItem).toHaveBeenCalledWith(
			'/root/packages/pkgA/src/components/button.test.ts',
			'button.test.ts',
			expect.anything(),
		);
	});

	it('should use projectPath as discovery root when configured', async () => {
		jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
			get: jest.fn((key: string, defaultValue?: unknown) => {
				if (key === 'jestrunner.projectPath') {
					return 'packages/pkgA';
				}
				return defaultValue;
			}),
		} as any);

		vscode.workspace.findFiles = jest.fn().mockResolvedValue([]);

		await discoverTests(
			mockWorkspaceFolder,
			mockTestController,
			mockJestConfig,
		);

		expect(vscode.workspace.findFiles).toHaveBeenCalledWith(
			expect.objectContaining({
				base: resolve(mockWorkspaceFolder.uri.fsPath, 'packages/pkgA'),
				pattern: '**/*.test.ts',
			}),
			'**/node_modules/**',
		);
	});

	it('should use absolute projectPath as-is for discovery root', async () => {
		jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
			get: jest.fn((key: string, defaultValue?: unknown) => {
				if (key === 'jestrunner.projectPath') {
					return '/external/repo';
				}
				return defaultValue;
			}),
		} as any);

		vscode.workspace.findFiles = jest.fn().mockResolvedValue([]);

		await discoverTests(
			mockWorkspaceFolder,
			mockTestController,
			mockJestConfig,
		);

		expect(vscode.workspace.findFiles).toHaveBeenCalledWith(
			expect.objectContaining({
				base: resolve(mockWorkspaceFolder.uri.fsPath, '/external/repo'),
				pattern: '**/*.test.ts',
			}),
			'**/node_modules/**',
		);
	});

	it.each([
		[
			'each of them once',
			['packages/a', './apps/web', 'packages/a/'],
			['packages/a', 'apps/web'],
		],
		[
			'none below another one',
			['packages/a/src', 'packages', 'packages-old'],
			['packages', 'packages-old'],
		],
		['an absolute one', ['/external/repo'], ['/external/repo']],
		['projectPath when the list is empty', [], ['app']],
	])(
		'searches the configured directories: %s',
		async (_, configured, searched) => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
				get: (key: string, defaultValue?: unknown) =>
					({
						'jestrunner.projectPath': 'app',
						'jestrunner.testSearchDirectories': configured,
					})[key] ?? defaultValue,
			} as any);
			const findFiles = jest
				.fn()
				.mockImplementation(async ({ base }) => [
					{ fsPath: resolve(base, 'cart.test.ts') },
				]);
			vscode.workspace.findFiles = findFiles;

			const files = await findTestFiles('/root', mockJestConfig);

			const directories = searched.map((dir) => resolve('/root', dir));
			expect(findFiles.mock.calls.map(([{ base }]) => base)).toEqual(
				directories,
			);
			expect(files).toEqual(
				directories.map((dir) => resolve(dir, 'cart.test.ts')),
			);
		},
	);

	it('should not create test items when configured projectPath has no matches', async () => {
		jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
			get: jest.fn((key: string, defaultValue?: unknown) => {
				if (key === 'jestrunner.projectPath') {
					return 'packages/does-not-exist';
				}
				return defaultValue;
			}),
		} as any);

		vscode.workspace.findFiles = jest.fn().mockResolvedValue([]);

		await discoverTests(
			mockWorkspaceFolder,
			mockTestController,
			mockJestConfig,
		);

		expect(vscode.workspace.findFiles).toHaveBeenCalledWith(
			expect.objectContaining({
				base: resolve(
					mockWorkspaceFolder.uri.fsPath,
					'packages/does-not-exist',
				),
				pattern: '**/*.test.ts',
			}),
			'**/node_modules/**',
		);
		expect(mockCreateTestItem).not.toHaveBeenCalled();
	});

	describe('with many files', () => {
		const fileCount = 120;

		/** Runs `action` and tells whether other work got a turn meanwhile. */
		const letsOtherWorkRun = async (action: () => Promise<void>) => {
			let otherWorkRan = false;
			setImmediate(() => {
				otherWorkRan = true;
			});
			await action();
			return otherWorkRan;
		};

		beforeEach(() => {
			vscode.workspace.findFiles = jest.fn().mockResolvedValue(
				Array.from({ length: fileCount }, (_, i) => ({
					fsPath: `/root/test${i}.test.ts`,
				})),
			);
		});

		it('lists the files without parsing them or blocking the event loop', async () => {
			expect(
				await letsOtherWorkRun(() =>
					discoverTests(
						mockWorkspaceFolder,
						mockTestController,
						mockJestConfig,
					),
				),
			).toBe(true);

			expect(parser.parseTestFile).not.toHaveBeenCalled();
		});

		it('parses each file once when asked to, without blocking', async () => {
			const files = Array.from({ length: fileCount }, (_, i) => {
				const item = new TestItem(`f${i}`, `f${i}`, {
					fsPath: `/root/f${i}`,
				} as any);
				item.canResolveChildren = true;
				return item as any;
			});

			expect(
				await letsOtherWorkRun(async () => {
					await Promise.all([
						parseUnparsedFiles(files, mockTestController),
						parseUnparsedFiles(files, mockTestController),
					]);
				}),
			).toBe(true);

			expect(parser.parseTestFile).toHaveBeenCalledTimes(fileCount);
		});
	});
});
