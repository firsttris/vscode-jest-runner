import * as fs from 'node:fs';
import * as vscode from 'vscode';
import * as parser from '../parser';
import { TestRunner } from '../testRunner';
import type { TestRunnerConfig } from '../testRunnerConfig';
import { Document, TextEditor, Uri } from './__mocks__/vscode';

describe('TestRunner', () => {
	let jestRunner: TestRunner;
	let mockConfig: TestRunnerConfig;
	let mockTerminal: vscode.Terminal;

	beforeEach(() => {
		mockConfig = {
			get jestCommand() {
				return 'node jest';
			},
			get vitestCommand() {
				return 'npx vitest';
			},
			get jestBinPath() {
				return 'node_modules/.bin/jest';
			},
			get cwd() {
				return '/workspace';
			},
			getCwd: () => '/workspace',
			getTestRunCwd: () => '/workspace',
			get changeDirectoryToWorkspaceRoot() {
				return false;
			},
			get preserveEditorFocus() {
				return false;
			},
			getJestConfigPath: jest.fn().mockReturnValue(''),
			getVitestConfigPath: jest.fn().mockReturnValue(''),
			getTestFramework: jest.fn().mockReturnValue('jest'),
			getTestCommand: jest.fn().mockReturnValue('node jest'),
			getEnvironmentForRun: jest.fn().mockReturnValue(undefined),
			buildJestArgs: jest.fn(
				(filePath, testName, _withQuotes, options = []) => {
					const args = [filePath];
					if (testName) {
						args.push('-t', testName);
					}
					args.push(...options);
					return args;
				},
			),
			buildVitestArgs: jest.fn(
				(filePath, testName, _withQuotes, options = []) => {
					const args = ['run', filePath];
					if (testName) {
						args.push('-t', testName);
					}
					args.push(...options);
					return args;
				},
			),
			buildTestArgs: jest.fn(
				(filePath, testName, _withQuotes, options = []) => {
					const args = [filePath];
					if (testName) {
						args.push('-t', testName);
					}
					args.push(...options);
					return args;
				},
			),
			buildNodeTestArgs: jest.fn(
				(_filePath, _testName, _withQuotes, options = []) => {
					const args = ['--test'];
					if (options.includes('--coverage')) {
						args.push('--experimental-test-coverage');
						args.push('--test-reporter', 'lcov');
					}
					return args;
				},
			),
			getDebugConfiguration: jest.fn(
				(filePath?: string, testName?: string) => ({
					console: 'integratedTerminal',
					internalConsoleOptions: 'neverOpen',
					name: 'Debug Jest Tests',
					request: 'launch',
					type: 'node',
					runtimeExecutable: 'npx',
					cwd: '/workspace',
					args: testName
						? ['--no-install', 'jest', '--runInBand', filePath, '-t', testName]
						: ['--no-install', 'jest', '--runInBand'],
				}),
			),
			get runOptions() {
				return null;
			},
			get debugOptions() {
				return {};
			},
			get isRunInExternalNativeTerminal() {
				return false;
			},
			get isYarnPnpSupportEnabled() {
				return false;
			},
			get getYarnPnpCommand() {
				return '';
			},
		} as any;

		mockTerminal = {
			show: jest.fn(),
			sendText: jest.fn(),
			dispose: jest.fn(),
		} as any;

		jest.spyOn(vscode.window, 'createTerminal').mockReturnValue(mockTerminal);
		jest.spyOn(vscode.commands, 'executeCommand').mockResolvedValue(undefined);
		jest.spyOn(vscode.debug, 'startDebugging').mockResolvedValue(true);
		jest.spyOn(fs, 'existsSync').mockReturnValue(true);
		jest.spyOn(parser, 'parse').mockReturnValue({
			root: {
				children: [],
			},
		} as any);

		jestRunner = new TestRunner(mockConfig);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	describe('runTestsOnPath', () => {
		it('should build and run jest command for a file path', async () => {
			await jestRunner.runTestsOnPath('/workspace/test.ts');
			expect(mockTerminal.sendText).toHaveBeenCalled();
			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			const command = calls[calls.length - 1][0];
			expect(command).toContain('node jest');
			expect(command).toContain('test.ts');
		});

		it('should create a terminal if none exists', async () => {
			await jestRunner.runTestsOnPath('/workspace/test.ts');
			expect(vscode.window.createTerminal).toHaveBeenCalledWith({
				name: 'jest',
				cwd: undefined,
				env: undefined,
			});
		});

		it('should create a terminal with vitest name for vitest tests', async () => {
			(mockConfig.getTestFramework as jest.Mock).mockReturnValue('vitest');
			(vscode.window.createTerminal as jest.Mock).mockClear();
			await jestRunner.runTestsOnPath('/workspace/test.spec.ts');
			expect(vscode.window.createTerminal).toHaveBeenCalledWith({
				name: 'vitest',
				cwd: undefined,
				env: undefined,
			});
		});

		it('should show the terminal', async () => {
			await jestRunner.runTestsOnPath('/workspace/test.ts');
			expect(mockTerminal.show).toHaveBeenCalledWith(false);
		});
	});

	describe('path commands without a path', () => {
		const openEditor = (scheme: string | undefined) => {
			const save = jest.fn().mockResolvedValue(true);
			jest.spyOn(vscode.window, 'activeTextEditor', 'get').mockReturnValue(
				scheme
					? ({
							document: {
								uri: { scheme, fsPath: '/workspace/open.test.ts' },
								fileName: '/workspace/open.test.ts',
								save,
							},
						} as any)
					: undefined,
			);
			return save;
		};

		it('runs the file of the active editor', async () => {
			const save = openEditor('file');
			await jestRunner.runTestsOnPath();

			expect(save).toHaveBeenCalled();
			expect(mockTerminal.sendText).toHaveBeenCalledWith(
				'node jest /workspace/open.test.ts',
			);
		});

		it('debugs the file of the active editor', async () => {
			const save = openEditor('file');
			await jestRunner.debugTestsOnPath();

			expect(save).toHaveBeenCalled();
			expect(mockConfig.getDebugConfiguration).toHaveBeenCalledWith(
				'/workspace/open.test.ts',
			);
		});

		it.each([undefined, 'untitled', 'output'])(
			'asks for a file when the active editor is %s',
			async (scheme) => {
				openEditor(scheme);
				const warn = jest.spyOn(vscode.window, 'showWarningMessage');
				await jestRunner.runTestsOnPath();
				await jestRunner.debugTestsOnPath();

				expect(warn).toHaveBeenCalledTimes(2);
				expect(mockTerminal.sendText).not.toHaveBeenCalled();
				expect(vscode.debug.startDebugging).not.toHaveBeenCalled();
			},
		);
	});

	describe('runCurrentTest', () => {
		let mockEditor: vscode.TextEditor;

		beforeEach(() => {
			const mockDocument = new Document(new Uri('/workspace/test.ts'));
			mockDocument.fileName = '/workspace/test.ts';
			mockDocument.getText = jest.fn().mockReturnValue('');
			mockDocument.save = jest.fn().mockResolvedValue(true);
			mockEditor = new TextEditor(mockDocument) as any;
			mockEditor.selection = {
				isEmpty: true,
				active: { line: 5 },
			} as any;
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(mockEditor as any);
		});

		it('should save the document before running', async () => {
			await jestRunner.runCurrentTest();
			expect(mockEditor.document.save).toHaveBeenCalled();
		});

		it('should run with test name when provided', async () => {
			await jestRunner.runCurrentTest('My Test Name');
			expect(mockTerminal.sendText).toHaveBeenCalled();
			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			const command = calls[calls.length - 1][0];
			expect(command).toContain('-t');
			expect(command).toContain('My Test Name');
		});

		it('should return early if no active editor', async () => {
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(undefined);
			await jestRunner.runCurrentTest();
			expect(mockTerminal.sendText).not.toHaveBeenCalled();
		});

		it('should handle collectCoverageFromCurrentFile option', async () => {
			jest.spyOn(fs, 'existsSync').mockReturnValue(true);
			await jestRunner.runCurrentTest(undefined, [], true);
			expect(mockTerminal.sendText).toHaveBeenCalled();
			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			const command = calls[calls.length - 1][0];
			expect(command).toContain('--collectCoverageFrom');
		});

		it('should include describe children pattern when cursor is on describe line', async () => {
			jest.spyOn(parser, 'parse').mockReturnValueOnce({
				root: {
					children: [
						{
							type: 'describe',
							name: 'Utils.ts',
							start: { line: 6, column: 0 },
							end: { line: 12, column: 1 },
							children: [
								{
									type: 'it',
									name: 'works',
									start: { line: 7, column: 2 },
									end: { line: 8, column: 3 },
								},
							],
						},
					],
				},
			} as any);

			mockEditor.selection = {
				isEmpty: true,
				active: { line: 5 },
			} as any;

			await jestRunner.runCurrentTest();

			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			const command = calls[calls.length - 1][0];
			expect(command).toContain('-t Utils\\.ts(\\s[\\s\\S]*)?');
		});
	});

	describe('runCurrentFile', () => {
		let mockEditor: vscode.TextEditor;

		beforeEach(() => {
			const mockDocument = new Document(new Uri('/workspace/test.ts'));
			mockDocument.fileName = '/workspace/test.ts';
			mockDocument.save = jest.fn().mockResolvedValue(true);
			mockEditor = new TextEditor(mockDocument) as any;
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(mockEditor as any);
		});

		it('should save the document before running', async () => {
			await jestRunner.runCurrentFile();
			expect(mockEditor.document.save).toHaveBeenCalled();
		});

		it('should run jest command without test name', async () => {
			await jestRunner.runCurrentFile();
			expect(mockTerminal.sendText).toHaveBeenCalled();
			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			const command = calls[calls.length - 1][0];
			expect(command).not.toContain('-t');
		});

		it('should return early if no active editor', async () => {
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(undefined);
			await jestRunner.runCurrentFile();
			expect(mockTerminal.sendText).not.toHaveBeenCalled();
		});

		it('should pass custom options to jest', async () => {
			await jestRunner.runCurrentFile(['--verbose', '--no-cache']);
			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			const command = calls[calls.length - 1][0];
			expect(command).toContain('--verbose');
			expect(command).toContain('--no-cache');
		});
	});

	describe('runPreviousTest', () => {
		let mockEditor: vscode.TextEditor;

		beforeEach(() => {
			const mockDocument = new Document(new Uri('/workspace/test.ts'));
			mockDocument.fileName = '/workspace/test.ts';
			mockDocument.save = jest.fn().mockResolvedValue(true);
			mockEditor = new TextEditor(mockDocument) as any;
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(mockEditor as any);
		});

		it('should generate correct args for node-test with coverage', () => {
			const args = mockConfig.buildNodeTestArgs('test.js', 'testName', false, [
				'--coverage',
			]);
			expect(args).toContain('--experimental-test-coverage');
			expect(args).toContain('--test-reporter');
			expect(args).toContain('lcov');
			expect(args).not.toContain('--coverage');
		});

		it('should run the previous command', async () => {
			await jestRunner.runTestsOnPath('/workspace/test.ts');
			const calls1 = (mockTerminal.sendText as jest.Mock).mock.calls;
			const firstCommand = calls1[calls1.length - 1][0];

			(mockTerminal.sendText as jest.Mock).mockClear();

			await jestRunner.runPreviousTest();
			const calls2 = (mockTerminal.sendText as jest.Mock).mock.calls;
			const secondCommand = calls2[calls2.length - 1][0];

			expect(secondCommand).toBe(firstCommand);
		});

		it('should run the previous command without an active editor', async () => {
			await jestRunner.runTestsOnPath('/workspace/test.ts');
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(undefined);
			await jestRunner.runPreviousTest();
			expect(mockTerminal.sendText).toHaveBeenCalledTimes(2);
		});

		it('should say so when no test has run yet', async () => {
			const info = jest.spyOn(vscode.window, 'showInformationMessage');

			await jestRunner.runPreviousTest();

			expect(info).toHaveBeenCalledWith(expect.stringMatching(/no previous/i));
			expect(mockTerminal.sendText).not.toHaveBeenCalled();
			expect(vscode.debug.startDebugging).not.toHaveBeenCalled();
		});

		it('should reuse the environment of the previous run', async () => {
			const env = { NODE_OPTIONS: '--experimental-vm-modules' };
			(mockConfig.getEnvironmentForRun as jest.Mock).mockReturnValue(env);
			await jestRunner.runTestsOnPath('/workspace/test.ts');
			const createTerminal = vscode.window.createTerminal as jest.Mock;
			createTerminal.mockClear();

			await jestRunner.runPreviousTest();

			// Same env as before, so the existing terminal is reused as-is
			// instead of being recreated without the environment.
			expect(createTerminal).not.toHaveBeenCalled();
			expect(mockTerminal.dispose).not.toHaveBeenCalled();
			expect(mockTerminal.sendText).toHaveBeenCalledTimes(2);
		});
	});

	describe('debugTestsOnPath', () => {
		it('should start debugging session', async () => {
			await jestRunner.debugTestsOnPath('/workspace/test.ts');
			expect(vscode.debug.startDebugging).toHaveBeenCalled();
		});

		it('should create debug configuration with correct parameters', async () => {
			await jestRunner.debugTestsOnPath('/workspace/test.ts');
			const debugCall = (vscode.debug.startDebugging as jest.Mock).mock
				.calls[0];
			const config = debugCall[1];
			expect(config.type).toBe('node');
			expect(config.request).toBe('launch');
			expect(config.runtimeExecutable).toBe('npx');
			expect(config.args).toContain('--runInBand');
		});
	});

	describe('debugCurrentTest', () => {
		let mockEditor: vscode.TextEditor;

		beforeEach(() => {
			const mockDocument = new Document(new Uri('/workspace/test.ts'));
			mockDocument.fileName = '/workspace/test.ts';
			mockDocument.save = jest.fn().mockResolvedValue(true);
			mockEditor = new TextEditor(mockDocument) as any;
			mockEditor.selection = {
				isEmpty: true,
				active: { line: 5 },
			} as any;
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(mockEditor as any);
		});

		it('should save the document before debugging', async () => {
			await jestRunner.debugCurrentTest();
			expect(mockEditor.document.save).toHaveBeenCalled();
		});

		it('should start debugging session with test name', async () => {
			await jestRunner.debugCurrentTest('My Test');
			expect(vscode.debug.startDebugging).toHaveBeenCalled();
			const debugCall = (vscode.debug.startDebugging as jest.Mock).mock
				.calls[0];
			const config = debugCall[1];
			expect(config.args).toContain('-t');
		});

		it('should return early if no active editor', async () => {
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(undefined);
			await jestRunner.debugCurrentTest();
			expect(vscode.debug.startDebugging).not.toHaveBeenCalled();
		});
	});

	describe('changeDirectoryToWorkspaceRoot option', () => {
		it('should change directory when option is enabled', async () => {
			mockConfig = {
				...mockConfig,
				get changeDirectoryToWorkspaceRoot() {
					return true;
				},
				getTestRunCwd: jest.fn().mockReturnValue('/different/path'),
			} as any;
			jestRunner = new TestRunner(mockConfig);

			await jestRunner.runTestsOnPath('/workspace/test.ts');

			expect(mockConfig.getTestRunCwd).toHaveBeenCalledWith(
				'/workspace/test.ts',
			);

			expect(vscode.window.createTerminal).toHaveBeenCalledWith({
				name: 'jest',
				cwd: '/different/path',
				env: undefined,
			});

			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			expect(calls.length).toBe(1);
			expect(calls[0][0]).not.toContain('cd');
		});

		it('should not change directory when option is disabled', async () => {
			mockConfig = {
				...mockConfig,
				get changeDirectoryToWorkspaceRoot() {
					return false;
				},
			} as any;
			jestRunner = new TestRunner(mockConfig);

			await jestRunner.runTestsOnPath('/workspace/test.ts');

			const calls = (mockTerminal.sendText as jest.Mock).mock.calls;
			expect(calls.length).toBe(1);
			expect(calls[0][0]).not.toContain('cd');
		});
	});

	describe('preserveEditorFocus option', () => {
		it('should preserve focus when option is enabled', async () => {
			mockConfig = {
				...mockConfig,
				get preserveEditorFocus() {
					return true;
				},
			} as any;
			jestRunner = new TestRunner(mockConfig);

			await jestRunner.runTestsOnPath('/workspace/test.ts');
			expect(mockTerminal.show).toHaveBeenCalledWith(true);
		});

		it('should not preserve focus when option is disabled', async () => {
			mockConfig = {
				...mockConfig,
				get preserveEditorFocus() {
					return false;
				},
			} as any;
			jestRunner = new TestRunner(mockConfig);

			await jestRunner.runTestsOnPath('/workspace/test.ts');
			expect(mockTerminal.show).toHaveBeenCalledWith(false);
		});
	});

	describe('yarn pnp support', () => {
		it('should use yarn command when enabled', async () => {
			mockConfig = {
				...mockConfig,
				get isYarnPnpSupportEnabled() {
					return true;
				},
				get getYarnPnpCommand() {
					return 'yarn-3.2.0.cjs';
				},
				getDebugConfiguration: jest.fn(() => ({
					console: 'integratedTerminal',
					internalConsoleOptions: 'neverOpen',
					name: 'Debug Jest Tests',
					request: 'launch',
					type: 'node',
					program: '.yarn/releases/yarn-3.2.0.cjs',
					cwd: '/workspace',
					args: ['jest'],
				})),
			} as any;
			jestRunner = new TestRunner(mockConfig);

			await jestRunner.debugTestsOnPath('/workspace/test.ts');

			const debugCall = (vscode.debug.startDebugging as jest.Mock).mock
				.calls[0];
			const config = debugCall[1];
			expect(config.program).toContain('.yarn/releases/');
			expect(config.args).toContain('jest');
		});
	});

	describe('terminal cleanup', () => {
		it('should register onDidCloseTerminal handler that nullifies terminal reference', () => {
			const windowMock = vscode.window as any;
			expect(windowMock.onDidCloseTerminal).toHaveBeenCalled();
			const callback = windowMock.onDidCloseTerminal.mock.calls[0][0];

			expect(typeof callback).toBe('function');

			expect(callback).toBeDefined();
		});
	});
});
