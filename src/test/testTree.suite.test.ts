import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
	collectTestsByFile,
	isPartiallySelected,
} from '../execution/TestCollector';
import { clearTestTree, getTestTree } from '../testTree';
import {
	TestController,
	type TestItem,
	Uri,
	WorkspaceConfiguration,
	WorkspaceFolder,
} from './__mocks__/vscode';

describe('Test Explorer grouped by suite', () => {
	let root: string;
	let folder: vscode.WorkspaceFolder;
	let settings: Record<string, unknown>;
	let mock: TestController;
	let controller: vscode.TestController;

	const write = (relativePath: string, content: string) => {
		const file = path.join(root, relativePath);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, content);
		return file;
	};
	const list = (...files: string[]) => {
		for (const file of files) getTestTree(controller).listFile(folder, file);
	};
	/** "title (description)" and the tests below, for each top-level item. */
	const outline = () => {
		const lines: string[] = [];
		mock.items.forEach((item) => {
			const children: string[] = [];
			item.children.forEach((child) => void children.push(child.label));
			lines.push(
				`${item.label} (${(item as any).description}): ${children.join(', ')}`,
			);
		});
		return lines;
	};

	beforeEach(() => {
		root = fs.realpathSync(
			fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-suites-')),
		);
		folder = new WorkspaceFolder(Uri.file(root)) as any;
		settings = { 'jestrunner.testExplorerGrouping': 'suite' };
		jest
			.spyOn(vscode.workspace, 'getConfiguration')
			.mockImplementation(() => new WorkspaceConfiguration(settings) as any);
		mock = new TestController('suites', 'suites');
		controller = mock as any;
	});

	afterEach(() => {
		jest.restoreAllMocks();
		fs.rmSync(root, { recursive: true, force: true });
	});

	const bar = (test: string) =>
		`describe('bar()', () => { it('${test}', () => {}); });`;

	it('shows the suites of all files side by side', () => {
		const a = path.join('src', 'lib', 'bar-a.test.js');
		const b = path.join('src', 'bar-b.test.js');
		const dynamic = path.join('src', 'dynamic.test.js');
		list(
			write(a, `${bar('one')}\nit('alone', () => {});`),
			write(b, bar('two')),
			write(dynamic, 'defineTests();'),
		);

		expect(outline()).toEqual([
			`bar() (${a}): one`,
			`alone (${a}): `,
			`bar() (${b}): two`,
			// Can still be run as a whole.
			`dynamic.test.js (${dynamic}): `,
		]);
	});

	it('follows changes of a file without touching the others', () => {
		const a = write('a.test.js', bar('one'));
		const b = write('b.test.js', bar('two'));
		list(a, b);

		write('a.test.js', `${bar('changed')}\n${bar('added')}`);
		getTestTree(controller).parseFile(folder, a);
		expect(outline()).toEqual([
			'bar() (b.test.js): two',
			'bar() (a.test.js): changed',
			'bar() (a.test.js): added',
		]);

		getTestTree(controller).removeFile(folder, a);
		expect(outline()).toEqual(['bar() (b.test.js): two']);
		expect(getTestTree(controller).isParsed(folder, a)).toBe(false);
	});

	it('ignores files outside the workspace', () => {
		const file = write('a.test.js', bar('one'));
		getTestTree(controller).parseFile(undefined, file);

		expect(outline()).toEqual([]);
	});

	it('knows whether a run covers the whole file', () => {
		const file = write(
			'a.test.js',
			"describe('x', () => { it('1', () => {}); it('2', () => {}); });\nit('3', () => {});",
		);
		list(file, write('b.test.js', bar('one')));
		const items: TestItem[] = [];
		mock.items.forEach((item) => void items.push(item));

		const isPartial = (include: TestItem[] | undefined) =>
			isPartiallySelected(
				controller,
				file,
				collectTestsByFile({ include } as any, controller).get(file),
			);

		expect(isPartial([items[0]])).toBe(true);
		expect(isPartial(items.slice(0, 2))).toBe(false);
		expect(isPartial(undefined)).toBe(false);
	});

	it('is replaced as a whole when the grouping changes', () => {
		const file = write('src/a.test.js', bar('one'));
		list(file);

		settings = {};
		clearTestTree(controller);
		list(file);

		expect(mock.items.size).toBe(1);
		expect(mock.items.get(path.join(root, 'src'))?.children.size).toBe(1);
	});
});
