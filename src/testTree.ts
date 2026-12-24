import { basename, dirname, relative } from 'node:path';
import * as vscode from 'vscode';
import { getTestExplorerGrouping } from './config/Settings';
import {
	addTestsOfFile,
	FILES_PER_BATCH,
	findFileTestItem,
	findFolderTestItem,
	findTestFiles,
	getOrCreateFileTestItem,
	isUnparsedFile,
	parseTestsInFile,
	yieldToEventLoop,
} from './testDiscovery';
import type { TestRunnerConfig } from './testRunnerConfig';

/** Where the tests of a file are in the Test Explorer, per grouping. */
export interface TestTree {
	/** Shows a file, unless it already is. */
	listFile(folder: vscode.WorkspaceFolder, filePath: string): void;
	/** Whether the tests of a file have been read. */
	isParsed(
		folder: vscode.WorkspaceFolder | undefined,
		filePath: string,
	): boolean;
	/** Reads the tests of a file, again if needed. */
	parseFile(folder: vscode.WorkspaceFolder | undefined, filePath: string): void;
	removeFile(
		folder: vscode.WorkspaceFolder | undefined,
		filePath: string,
	): void;
}

/** Folders → file → describe → test; files are parsed when needed. */
const createFolderTree = (controller: vscode.TestController): TestTree => ({
	listFile(folder, filePath) {
		getOrCreateFileTestItem(controller, folder, filePath);
	},

	isParsed(folder, filePath) {
		const item = findFileTestItem(controller, folder, filePath);
		return !!item && !isUnparsedFile(item);
	},

	parseFile(folder, filePath) {
		const item =
			findFileTestItem(controller, folder, filePath) ??
			(folder && getOrCreateFileTestItem(controller, folder, filePath));
		if (item) {
			item.children.replace([]);
			parseTestsInFile(filePath, item, controller);
		}
	},

	removeFile(folder, filePath) {
		controller.items.delete(filePath);
		if (folder) {
			findFolderTestItem(
				controller,
				folder,
				dirname(filePath),
			)?.children.delete(filePath);
		}
	},
});

type ItemsByFile = Map<string, Map<string, vscode.TestItem>>;

/** The top-level items of each file while grouped by suite. */
const suiteItems = new WeakMap<vscode.TestController, ItemsByFile>();

const getItemsByFile = (controller: vscode.TestController): ItemsByFile => {
	const items = suiteItems.get(controller) ?? new Map();
	suiteItems.set(controller, items);
	return items;
};

/**
 * The outer describe blocks and tests of all files side by side. Those with
 * the same title stay apart, with the file as their description: results are
 * matched, and runs filtered, per file. The titles are only known once a file
 * is parsed, so listing it parses it.
 */
const createSuiteTree = (controller: vscode.TestController): TestTree => {
	const itemsByFile = getItemsByFile(controller);

	const removeFile = (filePath: string) => {
		for (const id of itemsByFile.get(filePath)?.keys() ?? []) {
			controller.items.delete(id);
		}
		itemsByFile.delete(filePath);
	};

	const parseFile = (
		folder: vscode.WorkspaceFolder | undefined,
		filePath: string,
	) => {
		if (!folder) return;
		removeFile(filePath);
		const uri = vscode.Uri.file(filePath);
		const items = new Map<string, vscode.TestItem>();
		const add = (item: vscode.TestItem) => {
			item.description = relative(folder.uri.fsPath, filePath);
			items.set(item.id, item);
		};

		addTestsOfFile(filePath, { uri, children: { add } }, controller);
		if (items.size === 0) {
			// Its tests may be generated; the file itself can still be run.
			add(controller.createTestItem(filePath, basename(filePath), uri));
		}

		items.forEach((item) => void controller.items.add(item));
		itemsByFile.set(filePath, items);
	};

	return {
		listFile(folder, filePath) {
			if (!itemsByFile.has(filePath)) parseFile(folder, filePath);
		},
		isParsed: (_folder, filePath) => itemsByFile.has(filePath),
		parseFile,
		removeFile: (_folder, filePath) => removeFile(filePath),
	};
};

export const getTestTree = (controller: vscode.TestController): TestTree =>
	getTestExplorerGrouping() === 'suite'
		? createSuiteTree(controller)
		: createFolderTree(controller);

/** Empties the tree, whatever its grouping was. */
export const clearTestTree = (controller: vscode.TestController): void => {
	controller.items.replace([]);
	suiteItems.delete(controller);
};

/** The items without a parent that hold the tests of a file, by suite. */
export const getSuiteItemsOfFile = (
	controller: vscode.TestController,
	filePath: string,
): vscode.TestItem[] => [
	...(suiteItems.get(controller)?.get(filePath)?.values() ?? []),
];

export async function discoverTests(
	workspaceFolder: vscode.WorkspaceFolder,
	testController: vscode.TestController,
	jestConfig: TestRunnerConfig,
): Promise<void> {
	const testFiles = await findTestFiles(workspaceFolder.uri.fsPath, jestConfig);

	const tree = getTestTree(testController);
	for (const [index, file] of testFiles.entries()) {
		if (index > 0 && index % FILES_PER_BATCH === 0) {
			await yieldToEventLoop();
		}

		tree.listFile(workspaceFolder, file);
	}
}
