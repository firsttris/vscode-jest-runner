import {
	basename,
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
	sep,
} from 'node:path';
import * as vscode from 'vscode';
import { getProjectPath, getTestSearchDirectories } from './config/Settings';
import { parseTestFile } from './parser';
import { testFileCache } from './testDetection/testFileCache';
import type { TestRunnerConfig } from './testRunnerConfig';
import { logDebug, logError } from './utils/Logger';
import {
	type TestNode,
	updateTestNameIfUsingProperties,
} from './utils/TestNameUtils';

export async function discoverTests(
	workspaceFolder: vscode.WorkspaceFolder,
	testController: vscode.TestController,
	jestConfig: TestRunnerConfig,
): Promise<void> {
	const testFiles = await findTestFiles(workspaceFolder.uri.fsPath, jestConfig);

	for (const [index, file] of testFiles.entries()) {
		if (index > 0 && index % FILES_PER_BATCH === 0) {
			await yieldToEventLoop();
		}

		getOrCreateFileTestItem(testController, workspaceFolder, file);
	}
}

/**
 * Files are handled synchronously; yielding between batches keeps a large
 * workspace from blocking the extension host.
 */
const FILES_PER_BATCH = 50;

const yieldToEventLoop = (): Promise<void> =>
	new Promise((resolve) => setImmediate(resolve));

/**
 * File items are created without their tests, which are parsed once needed:
 * when the item is expanded, run or open in an editor.
 */
export const isUnparsedFile = (item: vscode.TestItem): boolean =>
	item.canResolveChildren;

/** Parses the unparsed files in `items` and below them, except `exclude`. */
export async function parseUnparsedFiles(
	items: Iterable<vscode.TestItem>,
	testController: vscode.TestController,
	exclude: readonly vscode.TestItem[] = [],
	token?: vscode.CancellationToken,
): Promise<void> {
	const files: vscode.TestItem[] = [];
	const collect = (item: vscode.TestItem) => {
		if (exclude.includes(item)) return;
		if (isUnparsedFile(item)) files.push(item);
		else item.children.forEach(collect);
	};
	for (const item of items) collect(item);

	for (const [index, file] of files.entries()) {
		if (index > 0 && index % FILES_PER_BATCH === 0) {
			await yieldToEventLoop();
			if (token?.isCancellationRequested) return;
		}
		// The yield may have let another run or an opened editor parse it.
		if (file.uri && isUnparsedFile(file)) {
			parseTestsInFile(file.uri.fsPath, file, testController);
		}
	}
}

export function getOrCreateFolderTestItem(
	testController: vscode.TestController,
	workspaceFolder: vscode.WorkspaceFolder,
	dirPath: string,
): vscode.TestItem | undefined {
	const relativeDir = relative(workspaceFolder.uri.fsPath, dirPath);
	if (!relativeDir || relativeDir === '' || relativeDir.startsWith('..')) {
		return undefined;
	}

	const parts = relativeDir.split(sep);
	let currentCollection = testController.items;
	let currentItem: vscode.TestItem | undefined;
	let currentPath = workspaceFolder.uri.fsPath;

	for (const part of parts) {
		currentPath = join(currentPath, part);
		const id = currentPath;
		let item = currentCollection.get(id);
		if (!item) {
			item = testController.createTestItem(
				id,
				part,
				vscode.Uri.file(currentPath),
			);
			item.canResolveChildren = false;
			currentCollection.add(item);
		}
		currentCollection = item.children;
		currentItem = item;
	}
	return currentItem;
}

export function findFolderTestItem(
	testController: vscode.TestController,
	workspaceFolder: vscode.WorkspaceFolder,
	dirPath: string,
): vscode.TestItem | undefined {
	const relativeDir = relative(workspaceFolder.uri.fsPath, dirPath);
	if (!relativeDir || relativeDir === '' || relativeDir.startsWith('..')) {
		return undefined;
	}

	const parts = relativeDir.split(sep);
	let currentCollection = testController.items;
	let currentItem: vscode.TestItem | undefined;
	let currentPath = workspaceFolder.uri.fsPath;

	for (const part of parts) {
		currentPath = join(currentPath, part);
		const item = currentCollection.get(currentPath);
		if (!item) {
			return undefined;
		}
		currentCollection = item.children;
		currentItem = item;
	}

	return currentItem;
}

/** Finds the item of an already discovered test file, nested or not. */
export function findFileTestItem(
	testController: vscode.TestController,
	workspaceFolder: vscode.WorkspaceFolder | undefined,
	filePath: string,
): vscode.TestItem | undefined {
	const rootItem = testController.items.get(filePath);
	if (rootItem || !workspaceFolder) {
		return rootItem;
	}

	return findFolderTestItem(
		testController,
		workspaceFolder,
		dirname(filePath),
	)?.children.get(filePath);
}

export function getOrCreateFileTestItem(
	testController: vscode.TestController,
	workspaceFolder: vscode.WorkspaceFolder,
	filePath: string,
): vscode.TestItem {
	const fileUri = vscode.Uri.file(filePath);
	const label = basename(filePath);
	const dirPath = dirname(filePath);

	const parentItem = getOrCreateFolderTestItem(
		testController,
		workspaceFolder,
		dirPath,
	);

	const existingItem = parentItem
		? parentItem.children.get(filePath)
		: testController.items.get(filePath);

	if (existingItem) {
		return existingItem;
	}

	const testItem = testController.createTestItem(filePath, label, fileUri);
	testItem.canResolveChildren = true;
	if (parentItem) {
		parentItem.children.add(testItem);
	} else {
		testController.items.add(testItem);
	}

	return testItem;
}

export function parseTestsInFile(
	filePath: string,
	parentItem: vscode.TestItem,
	testController: vscode.TestController,
): void {
	parentItem.canResolveChildren = false;
	try {
		const testFile = parseTestFile(filePath);

		if (!testFile?.root?.children) {
			return;
		}

		processTestNodes(
			testFile.root.children,
			parentItem,
			filePath,
			testController,
		);
	} catch (error) {
		logError(`Error parsing tests in ${filePath}`, error);
	}
}

export function processTestNodes(
	nodes: TestNode[],
	parentItem: vscode.TestItem,
	filePath: string,
	testController: vscode.TestController,
	namePrefix: string = '',
): void {
	for (const node of nodes) {
		if (!node.name) {
			continue;
		}

		const fullName = namePrefix ? `${namePrefix} ${node.name}` : node.name;

		const cleanTestName = updateTestNameIfUsingProperties(node.name);
		const cleanFullName = updateTestNameIfUsingProperties(fullName);

		const testId = `${filePath}:${node.type}:${node.start?.line || 0}:${cleanFullName || fullName}`;

		const testItem = testController.createTestItem(
			testId,
			cleanTestName || node.name,
			parentItem.uri,
		);

		testItem.tags =
			node.type === 'describe'
				? [new vscode.TestTag('suite')]
				: [new vscode.TestTag('test')];

		if (node.start && node.start.line > 0) {
			try {
				testItem.range = new vscode.Range(
					new vscode.Position(node.start.line - 1, node.start.column || 0),
					new vscode.Position(
						(node.end?.line || node.start.line) - 1,
						node.end?.column || 100,
					),
				);
			} catch (error) {
				logError(`Error setting range for ${node.name}`, error);
			}
		}

		parentItem.children.add(testItem);

		if (node.children && node.children.length > 0) {
			processTestNodes(
				node.children,
				testItem,
				filePath,
				testController,
				cleanFullName || fullName,
			);
		}
	}
}

/**
 * jestrunner.testSearchDirectories, else projectPath, else the whole folder.
 * Directories inside another one are left out: it already covers them.
 */
function getSearchDirectories(folderPath: string): string[] {
	const configured = getTestSearchDirectories();
	const directories = [
		...new Set(
			(configured.length > 0 ? configured : [getProjectPath() || '']).map(
				(directory) => resolve(folderPath, directory),
			),
		),
	];
	const isInside = (directory: string, other: string) => {
		const path = relative(other, directory);
		return path !== '' && !isAbsolute(path) && path.split(sep)[0] !== '..';
	};
	return directories.filter(
		(directory) => !directories.some((other) => isInside(directory, other)),
	);
}

export async function findTestFiles(
	folderPath: string,
	jestConfig: TestRunnerConfig,
): Promise<string[]> {
	const directories = getSearchDirectories(folderPath);
	logDebug(`Searching for tests in ${directories.join(', ')}`);

	const files: vscode.Uri[] = [];
	for (const directory of directories) {
		const pattern = new vscode.RelativePattern(
			directory,
			jestConfig.getAllPotentialSourceFiles(),
		);
		for (const file of await vscode.workspace.findFiles(
			pattern,
			'**/node_modules/**',
		)) {
			files.push(file);
		}
	}

	const testFiles: string[] = [];
	for (const [index, file] of files.entries()) {
		if (index > 0 && index % FILES_PER_BATCH === 0) {
			await yieldToEventLoop();
		}
		if (testFileCache.isTestFile(file.fsPath)) {
			testFiles.push(file.fsPath);
		}
	}
	return testFiles;
}
