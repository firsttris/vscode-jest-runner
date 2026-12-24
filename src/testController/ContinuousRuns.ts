import * as vscode from 'vscode';
import { collectTestsByFile } from '../execution/TestCollector';
import { testFileCache } from '../testDetection/testFileCache';
import { isUnparsedFile, parseUnparsedFiles } from '../testDiscovery';
import { logError } from '../utils/Logger';

/** Long enough for "Save All" and for the tree to parse a saved test file. */
const DEBOUNCE_MS = 300;

/** Files whose content tests usually depend on. */
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|json|vue|svelte|astro)$/i;

/** The id of a test without its line, which changes with edits above it. */
const withoutLine = (id: string): string =>
	id.replace(/:(describe|it|test):\d+:/, ':$1:');

const isSourceFile = (document: vscode.TextDocument): boolean =>
	SOURCE_FILE.test(document.uri.fsPath) &&
	!/[\\/]node_modules[\\/]/.test(document.uri.fsPath);

const workspacePath = (uri: vscode.Uri | undefined): string | undefined =>
	uri && vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;

/**
 * Continuous runs of the Test Explorer. They repeat normal runs when a file is
 * saved, instead of using the watch mode of the runners, so they work the same
 * for all frameworks. Only saves count: a file watcher would also see what the
 * tests or a build write, and start over and over.
 */
export class ContinuousRuns implements vscode.Disposable {
	/** Runs of all requests, one after another. */
	private queue: Promise<void> = Promise.resolve();
	private readonly active = new Set<vscode.Disposable>();

	constructor(
		private readonly testController: vscode.TestController,
		private readonly ensureTestsDiscovered: () => Promise<void>,
		private readonly runTests: (
			request: vscode.TestRunRequest,
			token: vscode.CancellationToken,
		) => Promise<void>,
	) {}

	/** Resolves when the user turns the continuous run off. */
	public start(
		request: vscode.TestRunRequest,
		token: vscode.CancellationToken,
	): Promise<void> {
		if (token.isCancellationRequested) return Promise.resolve();

		// Parsing a file replaces its test items, so only their ids are kept.
		const include = request.include?.map((item) => item.id);
		const exclude = (request.exclude ?? []).map((item) => item.id);
		const watchedFiles = new Set(
			[...(request.include ?? []), ...(request.exclude ?? [])].map(
				(item) => item.uri?.fsPath,
			),
		);
		let saved = new Map<string, vscode.Uri>();
		let timer: NodeJS.Timeout | undefined;

		const run = async () => {
			// An earlier run in the queue may have covered these files.
			if (token.isCancellationRequested || saved.size === 0) return;
			const files = Array.from(saved.values());
			saved = new Map();

			await this.ensureTestsDiscovered();
			// A new discovery drops the items of the tests until they are needed.
			await parseUnparsedFiles(
				this.findUnparsedFiles(watchedFiles),
				this.testController,
			);
			const selection = this.select(files, include, exclude);
			if (!selection || token.isCancellationRequested) return;
			await this.runTests(
				new vscode.TestRunRequest(
					selection.include,
					selection.exclude,
					request.profile,
					true,
				),
				token,
			);
		};

		const listener = vscode.workspace.onDidSaveTextDocument((document) => {
			if (!isSourceFile(document)) return;
			saved.set(document.uri.fsPath, document.uri);
			clearTimeout(timer);
			timer = setTimeout(() => {
				this.queue = this.queue
					.then(run)
					.catch((error) => logError('Continuous run failed', error));
			}, DEBOUNCE_MS);
		});

		return new Promise((resolve) => {
			const stop = {
				dispose: () => {
					clearTimeout(timer);
					saved.clear();
					listener.dispose();
					this.active.delete(stop);
					resolve();
				},
			};
			this.active.add(stop);
			token.onCancellationRequested(stop.dispose);
		});
	}

	/**
	 * The watched tests to run after `files` were saved: those in the files,
	 * or, as any test may depend on a file that is not a test, all of the
	 * same workspace folder.
	 */
	private select(
		files: vscode.Uri[],
		includeIds: string[] | undefined,
		excludeIds: string[],
	): { include: vscode.TestItem[]; exclude: vscode.TestItem[] } | undefined {
		const include = includeIds && this.findItems(includeIds);
		const exclude = this.findItems(excludeIds);

		let selected: vscode.TestItem[];
		if (files.every((file) => testFileCache.isTestFile(file.fsPath))) {
			const testsByFile = collectTestsByFile(
				{ include, exclude } as unknown as vscode.TestRunRequest,
				this.testController,
			);
			selected = files.flatMap((file) => testsByFile.get(file.fsPath) ?? []);
		} else {
			const folders = new Set(files.map(workspacePath));
			const watched = include ?? this.rootItems();
			selected = watched.filter((item) => folders.has(workspacePath(item.uri)));
		}
		return selected.length === 0 ? undefined : { include: selected, exclude };
	}

	private rootItems(): vscode.TestItem[] {
		const items: vscode.TestItem[] = [];
		this.testController.items.forEach((item) => void items.push(item));
		return items;
	}

	private findUnparsedFiles(
		filePaths: ReadonlySet<string | undefined>,
	): vscode.TestItem[] {
		const files: vscode.TestItem[] = [];
		const visit = (item: vscode.TestItem) => {
			if (!isUnparsedFile(item)) item.children.forEach(visit);
			else if (filePaths.has(item.uri?.fsPath)) files.push(item);
		};
		this.testController.items.forEach(visit);
		return files;
	}

	private findItems(ids: string[]): vscode.TestItem[] {
		if (ids.length === 0) return [];

		const byId = new Map<string, vscode.TestItem>();
		const visit = (item: vscode.TestItem) => {
			byId.set(item.id, item);
			const key = withoutLine(item.id);
			if (!byId.has(key)) byId.set(key, item);
			item.children.forEach(visit);
		};
		this.testController.items.forEach(visit);
		return ids.flatMap((id) => byId.get(id) ?? byId.get(withoutLine(id)) ?? []);
	}

	public dispose(): void {
		for (const run of [...this.active]) run.dispose();
	}
}
