import { statSync } from 'node:fs';
import * as vscode from 'vscode';
import { testFileCache } from '../testDetection/testFileCache';
import { getTestTree, type TestTree } from '../testTree';

/**
 * Keeps the tree in sync with the test files. The detection caches are already
 * up to date when its handlers run (see DetectionWatcher).
 */
export class TestFileWatcher {
	private disposables: vscode.Disposable[] = [];

	/**
	 * Modification time of the file content each file item was last parsed
	 * from. Saving in the editor fires both the save handler and the file
	 * system watcher; whichever comes second finds the file unchanged.
	 */
	private parsedMtimes = new Map<string, number>();

	constructor(
		private readonly testController: vscode.TestController,
		private readonly sourceFiles: vscode.FileSystemWatcher,
	) {
		this.setupFileWatcher();
		this.setupDocumentOpenHandler();
		this.setupDocumentSaveHandler();
	}

	private setupFileWatcher(): void {
		const onChange = this.sourceFiles.onDidChange((uri) =>
			this.updateIfParsed(uri),
		);

		const onCreate = this.sourceFiles.onDidCreate((uri) => {
			const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
			if (!workspaceFolder || !testFileCache.isTestFile(uri.fsPath)) {
				return;
			}
			this.updateIfParsed(uri);
			this.tree.listFile(workspaceFolder, uri.fsPath);
		});

		const onDelete = this.sourceFiles.onDidDelete((uri) => {
			this.parsedMtimes.delete(uri.fsPath);
			this.tree.removeFile(
				vscode.workspace.getWorkspaceFolder(uri),
				uri.fsPath,
			);
		});

		this.disposables.push(onChange, onCreate, onDelete);
	}

	private setupDocumentOpenHandler(): void {
		this.disposables.push(
			vscode.workspace.onDidOpenTextDocument((document) =>
				this.addOpenDocument(document),
			),
		);
		this.addOpenDocuments();
	}

	/** Open test files show their run buttons, so their tests are parsed. */
	public addOpenDocuments(): void {
		vscode.workspace.textDocuments.forEach((document) => {
			this.addOpenDocument(document);
		});
	}

	private addOpenDocument({ uri }: vscode.TextDocument): void {
		if (!testFileCache.isTestFile(uri.fsPath)) {
			return;
		}
		const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
		if (!this.tree.isParsed(workspaceFolder, uri.fsPath)) {
			this.tree.parseFile(workspaceFolder, uri.fsPath);
		}
	}

	private setupDocumentSaveHandler(): void {
		const saveHandler = vscode.workspace.onDidSaveTextDocument(({ uri }) => {
			if (testFileCache.isTestFile(uri.fsPath)) {
				this.update(uri);
			}
		});

		this.disposables.push(saveHandler);
	}

	/** The tree of the current grouping, which a setting may change. */
	private get tree(): TestTree {
		return getTestTree(this.testController);
	}

	private updateIfParsed(uri: vscode.Uri): void {
		const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
		if (this.tree.isParsed(workspaceFolder, uri.fsPath)) {
			this.update(uri);
		}
	}

	private update(uri: vscode.Uri): void {
		const filePath = uri.fsPath;
		const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
		const mtime = getMtime(filePath);
		if (
			mtime !== undefined &&
			this.parsedMtimes.get(filePath) === mtime &&
			this.tree.isParsed(workspaceFolder, filePath)
		) {
			return;
		}

		if (mtime === undefined) {
			this.parsedMtimes.delete(filePath);
		} else {
			this.parsedMtimes.set(filePath, mtime);
		}
		this.tree.parseFile(workspaceFolder, filePath);
	}

	public dispose(): void {
		this.disposables.forEach((d) => void d.dispose());
	}
}

function getMtime(filePath: string): number | undefined {
	try {
		return statSync(filePath).mtimeMs;
	} catch {
		return undefined;
	}
}
