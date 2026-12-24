import * as vscode from 'vscode';
import { JestTestController } from './TestController';
import { TestRunnerCodeLensProvider } from './TestRunnerCodeLensProvider';
import { DetectionWatcher } from './testDetection/DetectionWatcher';
import { testFileCache } from './testDetection/testFileCache';
import { TestRunner } from './testRunner';
import { TestRunnerConfig } from './testRunnerConfig';
import { logError } from './utils/Logger';

function wrapCommandHandler<T extends unknown[]>(
	handler: (...args: T) => Promise<void> | void,
	commandName: string,
): (...args: T) => Promise<void> {
	return async (...args: T) => {
		try {
			await handler(...args);
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : String(error);
			vscode.window.showErrorMessage(
				`Jest Runner (${commandName}): ${errorMessage}`,
			);
			logError(`Error in ${commandName}`, error);
		}
	};
}

function registerCommand<T extends unknown[]>(
	context: vscode.ExtensionContext,
	commandId: string,
	handler: (...args: T) => Promise<void> | void,
): void {
	const disposable = vscode.commands.registerCommand(
		commandId,
		wrapCommandHandler(handler, commandId.replace('extension.', '')),
	);
	context.subscriptions.push(disposable);
}

interface CodeLensMenuItem extends vscode.QuickPickItem {
	command: string;
	arguments: unknown[];
}

export function activate(context: vscode.ExtensionContext): void {
	const config = new TestRunnerConfig();
	const jestRunner = new TestRunner(config);
	const enabledCodeLensOptions = () =>
		config.isCodeLensEnabled ? config.codeLensOptions : [];
	const codeLensProvider = new TestRunnerCodeLensProvider(
		enabledCodeLensOptions(),
	);
	const detectionWatcher = new DetectionWatcher(
		config.getAllPotentialSourceFiles(),
	);

	const updateJestFileContext = () => {
		const filePath = vscode.window.activeTextEditor?.document.uri.fsPath;
		vscode.commands.executeCommand(
			'setContext',
			'jestrunner.isTestFile',
			filePath ? testFileCache.isTestFile(filePath) : false,
		);
	};

	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(() => updateJestFileContext()),
	);

	let testController: JestTestController | undefined;

	const updateTestExplorer = () => {
		const enabled = vscode.workspace
			.getConfiguration('jestrunner')
			.get('enableTestExplorer', false);
		if (
			enabled &&
			!testController &&
			vscode.workspace.workspaceFolders?.length
		) {
			try {
				testController = new JestTestController(context, detectionWatcher);
			} catch (error) {
				logError('Failed to initialize Test Explorer', error);
			}
		} else if (!enabled && testController) {
			testController.dispose();
			testController = undefined;
		}
	};

	context.subscriptions.push(
		// Also fires for changed jestrunner settings
		detectionWatcher.onDidChangeConfig(() => {
			updateTestExplorer();
			updateJestFileContext();
			codeLensProvider.setOptions(enabledCodeLensOptions());
		}),
		detectionWatcher.onDidChangeFile((filePath) => {
			const isOpen = vscode.workspace.textDocuments.some(
				(document) => document.uri.fsPath === filePath,
			);
			if (isOpen) {
				updateJestFileContext();
				codeLensProvider.refresh();
			}
		}),
		{ dispose: () => testController?.dispose() },
		codeLensProvider,
		detectionWatcher,
	);

	updateJestFileContext();
	updateTestExplorer();

	registerCommand(
		context,
		'extension.runJest',
		async (argument: Record<string, unknown> | string) =>
			jestRunner.runCurrentTest(argument),
	);

	registerCommand(
		context,
		'extension.runJestCoverage',
		async (argument: Record<string, unknown> | string) =>
			jestRunner.runCurrentTest(argument, ['--coverage']),
	);

	registerCommand(
		context,
		'extension.runJestCurrentTestCoverage',
		async (argument: Record<string, unknown> | string) =>
			jestRunner.runCurrentTest(argument, ['--coverage'], true),
	);

	registerCommand(
		context,
		'extension.runJestPath',
		async (argument?: vscode.Uri) =>
			jestRunner.runTestsOnPath(argument?.fsPath),
	);

	registerCommand(context, 'extension.runJestAndUpdateSnapshots', async () =>
		jestRunner.runCurrentTest('', ['-u']),
	);

	registerCommand(context, 'extension.runJestFile', async () =>
		jestRunner.runCurrentFile(),
	);

	registerCommand(
		context,
		'extension.debugJest',
		async (argument: Record<string, unknown> | string) => {
			if (typeof argument === 'string') {
				return jestRunner.debugCurrentTest(argument);
			}
			return jestRunner.debugCurrentTest();
		},
	);

	registerCommand(
		context,
		'extension.debugJestPath',
		async (argument?: vscode.Uri) =>
			jestRunner.debugTestsOnPath(argument?.fsPath),
	);

	registerCommand(context, 'extension.runPrevJest', async () =>
		jestRunner.runPreviousTest(),
	);

	registerCommand(context, 'extension.runJestFileWithCoverage', async () =>
		jestRunner.runCurrentFile(['--coverage']),
	);

	registerCommand(context, 'extension.runJestFileWithWatchMode', async () =>
		jestRunner.runCurrentFile(['--watch']),
	);

	registerCommand(
		context,
		'extension.watchJest',
		async (argument: Record<string, unknown> | string) =>
			jestRunner.runCurrentTest(argument, ['--watch']),
	);

	registerCommand(
		context,
		'extension.showCodeLensMenu',
		async (items: CodeLensMenuItem[]) => {
			const selected = await vscode.window.showQuickPick(items, {
				placeHolder: 'Select action to perform',
			});
			if (selected) {
				await vscode.commands.executeCommand(
					selected.command,
					...selected.arguments,
				);
			}
		},
	);

	const docSelectors: vscode.DocumentFilter[] = [
		{ pattern: config.getAllPotentialSourceFiles() },
	];
	context.subscriptions.push(
		vscode.languages.registerCodeLensProvider(docSelectors, codeLensProvider),
	);

	context.subscriptions.push({ dispose: () => jestRunner.dispose() });
}

export function deactivate(): void {}
