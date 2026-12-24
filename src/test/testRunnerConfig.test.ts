import * as fs from 'node:fs';
import * as moduleLib from 'node:module';
import { resolve } from 'node:path';
import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import * as frameworkDetection from '../testDetection/frameworkDetection';
import { TestRunnerConfig } from '../testRunnerConfig';
import { isWindows, normalizePath } from '../utils/PathUtils';
import {
	Document,
	TextEditor,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

const describes = {
	windows: isWindows() ? describe : describe.skip,
	linux: ['linux', 'darwin'].includes(process.platform)
		? describe
		: describe.skip,
};

const its = {
	windows: isWindows() ? it : it.skip,
	linux: ['linux', 'darwin'].includes(process.platform) ? it : it.skip,
};

beforeEach(() => cacheManager.invalidateAll());

describe('TestRunnerConfig', () => {
	describes.windows('Windows style paths', () => {
		let jestRunnerConfig: TestRunnerConfig;
		beforeEach(() => {
			jestRunnerConfig = new TestRunnerConfig();
			jest
				.spyOn(vscode.workspace, 'getWorkspaceFolder')
				.mockReturnValue(
					new WorkspaceFolder(new Uri('C:\\project') as any) as any,
				);
		});

		it.each([
			['absolute path (with \\)', 'C:\\project\\jestProject'],
			['absolute path (with /)', 'C:/project/jestProject'],
			['relative path', './jestProject'],
		])('%s', (_testName, projectPath) => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
				new WorkspaceConfiguration({
					'jestrunner.projectPath': projectPath,
				}),
			);

			expect(jestRunnerConfig.getCwd()).toBe('C:\\project\\jestProject');
		});
	});

	describes.linux('Linux style paths', () => {
		let jestRunnerConfig: TestRunnerConfig;

		// biome-ignore lint/suspicious/noDuplicateTestHooks: Biome does not recognize describes.linux as its own describe block
		beforeEach(() => {
			jestRunnerConfig = new TestRunnerConfig();
			jest
				.spyOn(vscode.workspace, 'getWorkspaceFolder')
				.mockReturnValue(
					new WorkspaceFolder(new Uri('/home/user/project') as any) as any,
				);
		});

		it.each([
			['absolute path', '/home/user/project/jestProject'],
			['relative path', './jestProject'],
		])('%s', (_testName, projectPath) => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
				new WorkspaceConfiguration({
					'jestrunner.projectPath': projectPath,
				}),
			);

			expect(jestRunnerConfig.getCwd()).toBe('/home/user/project/jestProject');
		});
	});

	describe('getCwd without a project path', () => {
		const scenarios: Array<
			[
				os: 'windows' | 'linux',
				name: string,
				behavior: string,
				workspacePath: string,
				openedFilePath: string,
				installedPath: string | undefined,
			]
		> = [
			[
				'linux',
				'jest dep installed in same path as the opened file',
				'returns the folder path of the opened file',
				'/home/user/workspace',
				'/home/user/workspace/jestProject/index.test.js',
				'/home/user/workspace/jestProject',
			],
			[
				'linux',
				'jest dep installed in parent path of the opened file',
				'returns the folder path of the parent of the opened file',
				'/home/user/workspace',
				'/home/user/workspace/jestProject/src/index.test.js',
				'/home/user/workspace/jestProject',
			],
			[
				'linux',
				'jest dep installed in an ancestor path of the opened file',
				'returns the folder path of the ancestor of the opened file',
				'/home/user/workspace',
				'/home/user/workspace/jestProject/deeply/nested/package/src/index.test.js',
				'/home/user/workspace/jestProject',
			],
			[
				'linux',
				'jest dep installed in the workspace of the opened file',
				"returns the folder path of the opened file's workspace",
				'/home/user/workspace',
				'/home/user/workspace/jestProject/deeply/nested/package/src/index.test.js',
				'/home/user/workspace',
			],
			[
				'linux',
				'jest dep not installed',
				'returns empty string',
				'/home/user/workspace',
				'/home/user/workspace/jestProject/deeply/nested/package/src/index.test.js',
				undefined,
			],
			[
				'windows',
				'jest dep installed in same path as the opened file',
				'returns the (normalized) folder path of the opened file',
				'C:\\workspace',
				'C:\\workspace\\jestProject\\src\\index.it.spec.js',
				'C:\\workspace\\jestProject\\src',
			],
			[
				'windows',
				'jest dep installed in parent path of the opened file',
				'returns the (normalized) folder path of the parent of the opened file',
				'C:\\workspace',
				'C:\\workspace\\jestProject\\src\\index.it.spec.js',
				'C:\\workspace\\jestProject',
			],
			[
				'windows',
				'jest dep installed in an ancestor path of the opened file',
				'returns the (normalized) folder path of the ancestor of the opened file',
				'C:\\workspace',
				'C:\\workspace\\jestProject\\deeply\\nested\\package\\src\\index.it.spec.js',
				'C:\\workspace\\jestProject',
			],
			[
				'windows',
				'jest dep installed in the workspace of the opened file',
				"returns the (normalized) folder path of the opened file's workspace",
				'C:\\workspace',
				'C:\\workspace\\jestProject\\src\\index.it.spec.js',
				'C:\\workspace',
			],
			[
				'windows',
				'jest dep not installed',
				'returns empty string',
				'C:\\workspace',
				'C:\\workspace\\jestProject\\src\\index.it.spec.js',
				undefined,
			],
		];

		describe.each(scenarios)(
			'%s: %s',
			(_os, _name, behavior, workspacePath, openedFilePath, installedPath) => {
				let jestRunnerConfig: TestRunnerConfig;

				beforeEach(() => {
					jestRunnerConfig = new TestRunnerConfig();
					jest
						.spyOn(vscode.workspace, 'getConfiguration')
						.mockReturnValue(new WorkspaceConfiguration({}));
					jest
						.spyOn(vscode.workspace, 'getWorkspaceFolder')
						.mockReturnValue(
							new WorkspaceFolder(new Uri(workspacePath) as any) as any,
						);
					jest
						.spyOn(vscode.window, 'activeTextEditor', 'get')
						.mockReturnValue(
							new TextEditor(new Document(new Uri(openedFilePath))) as any,
						);
					jest.spyOn(fs, 'statSync').mockImplementation((): any => ({
						isDirectory: () => !openedFilePath.endsWith('.ts'),
					}));

					// Mock findTestFrameworkDirectory to return the installed path
					jest
						.spyOn(frameworkDetection, 'findTestFrameworkDirectory')
						.mockReturnValue(
							installedPath
								? { directory: installedPath, framework: 'jest' as const }
								: undefined,
						);
				});

				its[_os](behavior, async () => {
					expect(jestRunnerConfig.getCwd()).toBe(
						installedPath ? normalizePath(installedPath) : workspacePath,
					);
				});
			},
		);
	});

	describe('getCwd', () => {
		const packagesDir = normalizePath('/repo/packages');
		const fileIn = (pkg: string) => `${packagesDir}/${pkg}/src/x.test.ts`;
		let jestRunnerConfig: TestRunnerConfig;

		beforeEach(() => {
			jestRunnerConfig = new TestRunnerConfig();
			jest
				.spyOn(vscode.workspace, 'getConfiguration')
				.mockReturnValue(new WorkspaceConfiguration({}));
			jest
				.spyOn(vscode.workspace, 'getWorkspaceFolder')
				.mockReturnValue(new WorkspaceFolder(new Uri('/repo') as any) as any);
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(
					new TextEditor(new Document(new Uri(fileIn('a')))) as any,
				);
			jest
				.spyOn(frameworkDetection, 'findTestFrameworkDirectory')
				.mockImplementation((filePath: string) => ({
					directory: normalizePath(filePath).split('/src/')[0],
					framework: 'jest' as const,
				}));
		});

		it('uses the package of the given file, not of the active editor', () => {
			expect(jestRunnerConfig.getCwd(fileIn('b'))).toBe(`${packagesDir}/b`);
		});

		it('falls back to the active editor without a file', () => {
			expect(jestRunnerConfig.getCwd()).toBe(`${packagesDir}/a`);
			expect(jestRunnerConfig.getCwd()).toBe(`${packagesDir}/a`);
		});

		describe('getTestRunCwd', () => {
			it('runs Jest from the package of the test file', () => {
				expect(jestRunnerConfig.getTestRunCwd(fileIn('b'))).toBe(
					`${packagesDir}/b`,
				);
			});

			it.each(['playwright', 'bun', 'deno', 'node-test'] as const)(
				'runs %s from the workspace when no config or package.json exists',
				(framework) => {
					jest
						.spyOn(frameworkDetection, 'findTestFrameworkDirectory')
						.mockReturnValue({
							directory: `${packagesDir}/b/src`,
							framework,
						});

					expect(jestRunnerConfig.getTestRunCwd(fileIn('b'))).toBe('/repo');
				},
			);

			it('prefers jestrunner.projectPath', () => {
				jest
					.spyOn(vscode.workspace, 'getConfiguration')
					.mockReturnValue(
						new WorkspaceConfiguration({ 'jestrunner.projectPath': 'app' }),
					);

				expect(jestRunnerConfig.getTestRunCwd(fileIn('b'))).toBe(
					resolve('/repo', 'app'),
				);
			});
		});
	});

	describe('getCodeLensOptions with enableCodeLens', () => {
		let jestRunnerConfig: TestRunnerConfig;

		beforeEach(() => {
			jestRunnerConfig = new TestRunnerConfig();
			jest
				.spyOn(vscode.workspace, 'getWorkspaceFolder')
				.mockReturnValue(
					new WorkspaceFolder(new Uri('/home/user/project') as any) as any,
				);
		});

		it('should return the options by default when no settings are configured', () => {
			jest
				.spyOn(vscode.workspace, 'getConfiguration')
				.mockReturnValue(
					new WorkspaceConfiguration({ 'jestrunner.codeLens': ['run'] }),
				);

			expect(
				jestRunnerConfig.getCodeLensOptions('/home/user/project/a.test.ts'),
			).toEqual(['run']);
		});

		it('should respect enableCodeLens when set to false', () => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
				new WorkspaceConfiguration({
					'jestrunner.codeLens': ['run'],
					'jestrunner.enableCodeLens': false,
				}),
			);

			expect(
				jestRunnerConfig.getCodeLensOptions('/home/user/project/a.test.ts'),
			).toEqual([]);
		});

		it('should respect enableCodeLens when set to true', () => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
				new WorkspaceConfiguration({
					'jestrunner.codeLens': ['run'],
					'jestrunner.enableCodeLens': true,
				}),
			);

			expect(
				jestRunnerConfig.getCodeLensOptions('/home/user/project/a.test.ts'),
			).toEqual(['run']);
		});
	});

	describe('getAllPotentialSourceFiles', () => {
		let jestRunnerConfig: TestRunnerConfig;

		beforeEach(() => {
			jestRunnerConfig = new TestRunnerConfig();
		});

		it('should return broad pattern for VS Code APIs', () => {
			expect(jestRunnerConfig.getAllPotentialSourceFiles()).toBe(
				'**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}',
			);
		});
		describe('Command Generation', () => {
			let jestRunnerConfig: TestRunnerConfig;

			beforeEach(() => {
				jestRunnerConfig = new TestRunnerConfig();
				jest
					.spyOn(vscode.workspace, 'getWorkspaceFolder')
					.mockReturnValue(
						new WorkspaceFolder(new Uri('/home/user/project') as any) as any,
					);
				jest
					.spyOn(vscode.workspace, 'getConfiguration')
					.mockReturnValue(new WorkspaceConfiguration({}));

				const mockRequire = {
					resolve: jest.fn().mockImplementation((pkg: string) => {
						if (pkg === 'jest/package.json') {
							return '/home/user/project/node_modules/jest/package.json';
						}
						if (pkg === 'vitest/package.json') {
							return '/home/user/project/node_modules/vitest/package.json';
						}
						throw new Error(`Cannot find module '${pkg}'`);
					}),
				};
				jest
					.spyOn(moduleLib, 'createRequire')
					.mockReturnValue(mockRequire as any);

				jest.spyOn(fs, 'readFileSync').mockImplementation((path: any) => {
					if (path === '/home/user/project/node_modules/jest/package.json') {
						return JSON.stringify({ bin: './bin/jest.js' });
					}
					if (path === '/home/user/project/node_modules/vitest/package.json') {
						return JSON.stringify({ bin: { vitest: './vitest.mjs' } });
					}
					return '{}';
				});
			});

			its.linux(
				'should prefix jest command with node when binary is resolved',
				() => {
					jest.spyOn(fs, 'existsSync').mockReturnValue(true);

					const command = jestRunnerConfig.getJestCommand();

					// Expect direct execution via resolved path
					expect(command).toContain('node ');
					expect(command).toContain('jest/bin/jest.js');
				},
			);

			its.linux(
				'should prefix vitest command with node when binary is resolved',
				() => {
					jest.spyOn(fs, 'existsSync').mockReturnValue(true);

					const command = jestRunnerConfig.getVitestCommand();

					expect(command).toContain('node ');
					expect(command).toContain('vitest/vitest.mjs');
				},
			);

			it('should fallback to npx for jest if binary not found', () => {
				// Mock fail to find script
				jest.spyOn(fs, 'existsSync').mockReturnValue(false);

				const command = jestRunnerConfig.getJestCommand();
				expect(command).toBe('npx --no-install jest');
			});
		});
	});
});
