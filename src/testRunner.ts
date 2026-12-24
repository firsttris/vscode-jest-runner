import { existsSync } from 'node:fs';
import * as vscode from 'vscode';
import {
	getActionOptions,
	translateActionOptions,
	UnsupportedActionError,
} from './frameworks';
import { parse } from './parser';
import { TerminalManager } from './TerminalManager';
import type { TestRunnerConfig } from './testRunnerConfig';
import { getDirName, getFileName } from './utils/PathUtils';
import { quoteArgsForTerminal } from './utils/ShellUtils';
import {
	escapeRegExp,
	findFullTestName,
	quote,
	type TestNode,
	unquote,
} from './utils/TestNameUtils';

interface DebugCommand {
	documentUri: vscode.Uri;
	config: vscode.DebugConfiguration;
}

export class TestRunner {
	private previousCommand: string | DebugCommand | undefined;

	private previousFramework: string | undefined;

	private previousEnv: Record<string, string> | undefined;

	private previousCwd: string | undefined;

	private terminalManager = new TerminalManager();

	private isExecuting: boolean = false;

	constructor(private readonly config: TestRunnerConfig) {}

	/** Without a path (Command Palette, keybinding) the active file is run. */
	public async runTestsOnPath(path?: string): Promise<void> {
		const targetPath = path ?? (await this.saveActiveFile());
		if (!targetPath) {
			return;
		}

		const command = this.buildCommand(targetPath);
		await this.executeCommand(command, targetPath);
	}

	/** Saves the active file and returns its path, or tells that none is open. */
	private async saveActiveFile(): Promise<string | undefined> {
		const document = vscode.window.activeTextEditor?.document;
		// Untitled files and the output panel are active editors too.
		if (document?.uri.scheme !== 'file') {
			vscode.window.showWarningMessage(
				'Open a test file first, or right-click a test file or folder in the explorer.',
			);
			return undefined;
		}

		await document.save();
		return document.fileName;
	}

	public async runCurrentTest(
		argument?: Record<string, unknown> | string,
		options?: string[],
		collectCoverageFromCurrentFile?: boolean,
	): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			return;
		}

		await editor.document.save();

		const filePath = editor.document.fileName;
		const currentTestName = typeof argument === 'string' ? argument : undefined;
		const testName = currentTestName || this.findCurrentTestName(editor);

		const finalOptions = this.resolveOptions(
			filePath,
			options,
			collectCoverageFromCurrentFile,
		);
		if (!finalOptions) {
			return;
		}
		const command = this.buildCommand(filePath, testName, finalOptions);
		await this.executeCommand(command, filePath);
	}

	public async runCurrentFile(options?: string[]): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			return;
		}

		await editor.document.save();

		const filePath = editor.document.fileName;
		const finalOptions = this.resolveOptions(filePath, options);
		if (!finalOptions) {
			return;
		}
		const command = this.buildCommand(filePath, undefined, finalOptions);
		await this.executeCommand(command, filePath);
	}

	public async runPreviousTest(): Promise<void> {
		if (!this.previousCommand) {
			vscode.window.showInformationMessage(
				'There is no previous test run to repeat yet.',
			);
			return;
		}

		await vscode.window.activeTextEditor?.document.save();

		if (typeof this.previousCommand === 'string') {
			await this.runTerminalCommand(
				this.previousCommand,
				this.previousFramework,
				this.previousCwd,
				this.previousEnv,
			);
		} else {
			await this.executeDebugCommand(this.previousCommand);
		}
	}

	public async debugTestsOnPath(path?: string): Promise<void> {
		const targetPath = path ?? (await this.saveActiveFile());
		if (!targetPath) {
			return;
		}

		const debugConfig = this.config.getDebugConfiguration(targetPath);

		await this.executeDebugCommand({
			config: debugConfig,
			documentUri: vscode.Uri.file(targetPath),
		});
	}

	public async debugCurrentTest(currentTestName?: string): Promise<void> {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			return;
		}

		await editor.document.save();

		const filePath = editor.document.fileName;
		const testName = currentTestName || this.findCurrentTestName(editor);
		const debugConfig = this.config.getDebugConfiguration(filePath, testName);

		await this.executeDebugCommand({
			config: debugConfig,
			documentUri: editor.document.uri,
		});
	}

	private async executeDebugCommand(debugCommand: DebugCommand) {
		if (this.isExecuting) {
			vscode.window.showWarningMessage(
				'Another debug session is already starting. Please wait.',
			);
			return;
		}

		this.isExecuting = true;
		try {
			await vscode.debug.startDebugging(
				vscode.workspace.getWorkspaceFolder(debugCommand.documentUri),
				debugCommand.config,
			);

			this.previousCommand = debugCommand;
		} finally {
			this.isExecuting = false;
		}
	}

	private isDescribeBlockLine(
		selectedLine: number,
		nodes: TestNode[] | undefined,
	): boolean {
		if (!nodes) {
			return false;
		}

		for (const node of nodes) {
			if (
				node.type === 'describe' &&
				node.start?.line === selectedLine &&
				(node.children?.length ?? 0) > 0
			) {
				return true;
			}

			if (this.isDescribeBlockLine(selectedLine, node.children)) {
				return true;
			}
		}

		return false;
	}

	private findCurrentTestName(editor: vscode.TextEditor): string | undefined {
		const { selection, document } = editor;
		if (!selection.isEmpty) {
			return unquote(document.getText(selection));
		}

		const selectedLine = selection.active.line + 1;
		const filePath = editor.document.fileName;
		const testFile = parse(filePath);
		const children = testFile.root.children as TestNode[] | undefined;

		const fullTestName = findFullTestName(selectedLine, children || []);
		if (!fullTestName) {
			return undefined;
		}

		const escapedName = escapeRegExp(fullTestName);
		return this.isDescribeBlockLine(selectedLine, children)
			? `${escapedName}(\\s[\\s\\S]*)?`
			: escapedName;
	}

	private buildCommand(
		filePath: string,
		testName?: string,
		options?: string[],
	): string {
		const command = this.config.getTestCommand(filePath);
		const args = quoteArgsForTerminal(
			this.config.buildTestArgs(filePath, testName, true, options),
			vscode.env.shell,
		);
		return `${command} ${args.join(' ')}`;
	}

	/**
	 * The options of an action as the framework of `filePath` takes them, or
	 * undefined, after a message, if it does not support the action.
	 */
	private resolveOptions(
		filePath: string,
		options: string[] = [],
		collectCoverageFromCurrentFile = false,
	): string[] | undefined {
		const framework = this.config.getTestFramework(filePath);
		try {
			return [
				...translateActionOptions(framework, options),
				...(collectCoverageFromCurrentFile
					? [
							...getActionOptions(framework, 'currentFileCoverage'),
							quote(this.getCoverageTarget(filePath)),
						]
					: []),
			];
		} catch (error) {
			if (!(error instanceof UnsupportedActionError)) throw error;
			vscode.window.showWarningMessage(error.message);
			return undefined;
		}
	}

	/** Glob of the file under test, or of its folder when there is none. */
	private getCoverageTarget(filePath: string): string {
		const targetFileDir = getDirName(filePath);
		const targetFileName = getFileName(filePath).replace(
			/\.(test|spec)\./,
			'.',
		);

		return existsSync(`${targetFileDir}/${targetFileName}`)
			? `**/${targetFileName}`
			: `**/${getFileName(targetFileDir)}/**`;
	}

	private async executeCommand(
		command: string,
		filePath: string,
	): Promise<void> {
		const framework = this.config.getTestFramework(filePath);
		const env = this.config.getEnvironmentForRun(framework);
		this.previousCommand = command;
		this.previousFramework = framework;
		this.previousEnv = env;

		const cwd = this.config.changeDirectoryToWorkspaceRoot
			? this.config.getTestRunCwd(filePath)
			: undefined;
		this.previousCwd = cwd;

		await this.runTerminalCommand(command, framework, cwd, env);
	}

	private async runTerminalCommand(
		command: string,
		framework?: string,
		cwd?: string,
		env?: Record<string, string>,
	) {
		await this.terminalManager.runCommand(command, {
			framework,
			cwd,
			env,
			preserveEditorFocus: this.config.preserveEditorFocus,
		});
	}

	public dispose() {
		this.terminalManager.dispose();
	}
}
