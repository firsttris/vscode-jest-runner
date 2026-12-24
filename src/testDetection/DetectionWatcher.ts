import * as vscode from 'vscode';
import { cacheManager } from '../cache/CacheManager';
import { TestConfigWatcher } from '../testController/TestConfigWatcher';
import { testFileCache } from './testFileCache';

/**
 * Keeps the detection caches up to date, whether or not the Test Explorer is
 * enabled. Its watchers are shared with the Test Explorer, whose handlers are
 * registered later and so already see the invalidated caches.
 */
export class DetectionWatcher {
	/** Events of all files that may be tests. */
	public readonly sourceFiles: vscode.FileSystemWatcher;

	private readonly configWatcher = new TestConfigWatcher();
	/** A framework config, a package.json or a jestrunner setting changed. */
	public readonly onDidChangeConfig = this.configWatcher.onDidChange;

	private readonly _onDidChangeFile = new vscode.EventEmitter<string>();
	/** The detection result of this file was dropped. */
	public readonly onDidChangeFile = this._onDidChangeFile.event;

	private readonly disposables: vscode.Disposable[];

	constructor(sourceFilePattern: string) {
		this.sourceFiles =
			vscode.workspace.createFileSystemWatcher(sourceFilePattern);

		const invalidate = (uri: vscode.Uri) => this.invalidateFile(uri.fsPath);
		this.disposables = [
			this.configWatcher.onDidChange(() => testFileCache.invalidate()),
			this.sourceFiles.onDidChange(invalidate),
			this.sourceFiles.onDidCreate(invalidate),
			this.sourceFiles.onDidDelete(invalidate),
			vscode.workspace.onDidSaveTextDocument((document) =>
				invalidate(document.uri),
			),
			this.sourceFiles,
			this.configWatcher,
			this._onDidChangeFile,
		];
	}

	/** Files never classified (build output, for example) have nothing to drop. */
	private invalidateFile(filePath: string): void {
		if (!cacheManager.hasFile(filePath)) {
			return;
		}
		testFileCache.invalidate(filePath);
		this._onDidChangeFile.fire(filePath);
	}

	public dispose(): void {
		this.disposables.forEach((d) => void d.dispose());
	}
}
