import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { ContinuousRuns } from '../testController/ContinuousRuns';
import { testFileCache } from '../testDetection/testFileCache';
import { parseTestsInFile } from '../testDiscovery';
import {
	CancellationTokenSource,
	TestController,
	TestItem,
	Uri,
} from './__mocks__/vscode';

const A = '/ws/a.test.ts';
const B = '/ws/lib/b.test.ts';

describe('ContinuousRuns', () => {
	let controller: TestController;
	let save: (file: string) => void;
	let runTests: jest.Mock;
	let runs: ContinuousRuns;
	let source: CancellationTokenSource;

	/** A file with the tests "one" and "two", the first at `line`. */
	const parseFile = (file: string, line = 1) => {
		const item = new TestItem(file, file, Uri.file(file) as any);
		for (const [index, name] of ['one', 'two'].entries()) {
			item.children.add(
				new TestItem(`${file}:it:${line + index}:${name}`, name, item.uri),
			);
		}
		controller.items.add(item);
		return item;
	};
	const test = (file: string, name: string) => {
		let found: TestItem | undefined;
		controller.items.get(file)?.children.forEach((child) => {
			if (child.label === name) found = child;
		});
		return found as TestItem;
	};
	const start = (include?: TestItem[], exclude: TestItem[] = []) =>
		runs.start(
			{ include, exclude, profile: 'Run', continuous: true } as any,
			source.token as any,
		);
	const requestedIds = () =>
		runTests.mock.calls.map(([request]) =>
			request.include?.map((item: TestItem) => item.id),
		);
	const settle = () => jest.advanceTimersByTimeAsync(1000);

	beforeEach(() => {
		jest.useFakeTimers();
		controller = new TestController('id', 'label');
		parseFile(A);
		parseFile(B);
		source = new CancellationTokenSource();
		const listeners = new Set<(document: unknown) => void>();
		jest
			.spyOn(vscode.workspace, 'onDidSaveTextDocument')
			.mockImplementation((listener: any) => {
				listeners.add(listener);
				return { dispose: () => listeners.delete(listener) } as any;
			});
		save = (file) => {
			for (const listener of listeners) listener({ uri: Uri.file(file) });
		};
		jest
			.spyOn(testFileCache, 'isTestFile')
			.mockImplementation((file) => file.includes('.test.'));
		jest
			.spyOn(vscode.workspace, 'getWorkspaceFolder')
			.mockImplementation(
				(uri) => ({ uri: Uri.file(`/${uri.fsPath.split('/')[1]}`) }) as any,
			);
		runTests = jest.fn().mockResolvedValue(undefined);
		runs = new ContinuousRuns(controller as any, async () => {}, runTests);
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('runs the tests of a saved test file, once for a burst of saves', async () => {
		start();
		await settle();
		expect(runTests).not.toHaveBeenCalled();

		save(A);
		save(A);
		await settle();

		expect(requestedIds()).toEqual([[`${A}:it:1:one`, `${A}:it:2:two`]]);
		expect(runTests.mock.calls[0][0]).toMatchObject({
			profile: 'Run',
			continuous: true,
		});
	});

	it('runs all watched tests when another source file is saved', async () => {
		start([controller.items.get(B) as TestItem]);
		save('/ws/src/util.ts');
		await settle();
		expect(requestedIds()).toEqual([[B]]);
	});

	it('runs only the workspace folder of the saved file when all tests are watched', async () => {
		const other = '/ws2/c.test.ts';
		parseFile(other);
		start();
		save('/ws2/src/util.ts');
		await settle();
		expect(requestedIds()).toEqual([[other]]);
	});

	it('still finds a watched test when a new discovery left its file unparsed', async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-watch-'));
		const file = path.join(dir, 'd.test.ts');
		fs.writeFileSync(file, "\nit('one', () => {});\nit('two', () => {});\n");
		const addUnparsed = () => {
			const item = new TestItem(file, file, Uri.file(file) as any);
			item.canResolveChildren = true;
			controller.items.add(item);
			return item;
		};
		parseTestsInFile(file, addUnparsed() as any, controller as any);
		start([test(file, 'one')]);

		addUnparsed();
		save(path.join(dir, 'util.ts'));
		await settle();
		fs.rmSync(dir, { recursive: true });

		expect(requestedIds()).toEqual([[test(file, 'one').id]]);
	});

	it.each([
		A,
		'/ws/README.md',
		'/ws/node_modules/x/index.js',
		'/other-folder/src/util.ts',
	])(
		'runs nothing when %s is saved while another file is watched',
		async (file) => {
			start([controller.items.get(B) as TestItem]);
			save(file);
			await settle();
			expect(runTests).not.toHaveBeenCalled();
		},
	);

	it('finds the watched and excluded tests again after the file was parsed anew', async () => {
		start([controller.items.get(A) as TestItem], [test(A, 'two')]);
		save(A);
		// A line was inserted above the tests.
		parseFile(A, 2);
		await settle();
		save('/ws/src/util.ts');
		await settle();

		expect(requestedIds()).toEqual([[`${A}:it:2:one`], [A]]);
		expect(runTests.mock.calls[0][0].include[0]).toBe(test(A, 'one'));
		expect(runTests.mock.calls[1][0].exclude).toEqual([test(A, 'two')]);
	});

	it('does not overlap runs, but repeats for saves during one', async () => {
		let finish = () => {};
		runTests.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finish = resolve;
				}),
		);
		start();
		save(A);
		await settle();
		save(B);
		await settle();
		save(B);
		await settle();
		expect(runTests).toHaveBeenCalledTimes(1);

		finish();
		await settle();
		expect(runTests).toHaveBeenCalledTimes(2);
		expect(requestedIds()[1]).toEqual([`${B}:it:1:one`, `${B}:it:2:two`]);
	});

	it('stops for good on cancel, also what is pending', async () => {
		const done = start();
		save(A);
		source.cancel();
		await settle();
		save(A);
		await settle();

		await expect(done).resolves.toBeUndefined();
		expect(runTests).not.toHaveBeenCalled();
	});

	it('goes on after a failed run', async () => {
		runTests.mockRejectedValueOnce(new Error('boom'));
		start();
		save(A);
		await settle();
		save(A);
		await settle();
		expect(runTests).toHaveBeenCalledTimes(2);
	});
});
