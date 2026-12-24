import * as vscode from 'vscode';
import { TestRunnerConfig } from '../testRunnerConfig';
import {
	Document,
	TextEditor,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

// enableESM keeps the NODE_OPTIONS of the environment the tests run in.
beforeEach(() => {
	delete process.env.NODE_OPTIONS;
});

describe('TestRunnerConfig', () => {
	describe('getEnvironmentForRun', () => {
		let jestRunnerConfig: TestRunnerConfig;
		const mockFilePath = '/home/user/project/src/test.spec.ts';

		beforeEach(() => {
			jestRunnerConfig = new TestRunnerConfig();
			jest
				.spyOn(vscode.workspace, 'getWorkspaceFolder')
				.mockReturnValue(
					new WorkspaceFolder(new Uri('/home/user/project') as any) as any,
				);
			jest
				.spyOn(vscode.window, 'activeTextEditor', 'get')
				.mockReturnValue(
					new TextEditor(new Document(new Uri(mockFilePath) as any)) as any,
				);
		});

		it('should return undefined when enableESM is false (default)', () => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
				new WorkspaceConfiguration({
					'jestrunner.enableESM': false,
				}),
			);

			const env = jestRunnerConfig.getEnvironmentForRun('jest', undefined);
			expect(env).toBeUndefined();
		});

		it('should return NODE_OPTIONS when enableESM is true', () => {
			jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
				new WorkspaceConfiguration({
					'jestrunner.enableESM': true,
				}),
			);

			const env = jestRunnerConfig.getEnvironmentForRun('jest', undefined);
			expect(env).toEqual({ NODE_OPTIONS: '--experimental-vm-modules' });
		});

		it.each(['vitest', 'node-test'] as const)(
			'should not set NODE_OPTIONS for %s, which supports ES modules natively',
			(framework) => {
				jest.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue(
					new WorkspaceConfiguration({
						'jestrunner.enableESM': true,
					}),
				);

				expect(
					jestRunnerConfig.getEnvironmentForRun(framework, undefined),
				).toBeUndefined();
			},
		);
	});
});
