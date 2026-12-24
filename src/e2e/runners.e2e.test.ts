/**
 * Test Explorer runs of real Jest and Vitest processes, as opposed to the
 * unit tests that mock spawning. Covers what only a real process can show,
 * especially on Windows: command lines through cmd.exe, quoting of special
 * test names, reporters loaded from the temp directory, result matching and
 * killing the process tree on cancel.
 *
 * Run with `npm run test:e2e` (CI does on Windows, Linux and macOS).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
	CancellationTokenSource,
	TestController,
	type TestItem,
	Uri,
	WorkspaceFolder,
} from '../test/__mocks__/vscode';
import { getSuiteItemsOfFile, getTestTree } from '../testTree';
import {
	addJestAndVitestProjects,
	discover,
	findTest,
	isRunning,
	linkedRoot,
	logs,
	openWorkspace,
	readIfExists,
	root,
	runTests,
	SPECIAL_NAMES,
	settings,
	useWorkspace,
	waitFor,
	withLogs,
	write,
} from './support';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

/** Logs, diffs and namesakes, on top of the shared projects. */
const addFixtures = () => {
	addJestAndVitestProjects();

	write('node-project/package.json', JSON.stringify({ name: 'node-project' }));
	write(
		'node-project/names.test.mjs',
		`import { describe, it } from 'node:test';
import { appendFileSync } from 'node:fs';
const ran = (name) => () => {
	console.log('log of ' + name);
	appendFileSync(new URL('./ran.txt', import.meta.url), name + ';');
};
const dynamic = ['dynamic'].join('');
describe('a', () => { it('works', ran('a works')); });
describe('b', () => {
	it('works', ran('b works'));
	it('works twice', ran('b works twice'));
	it('(done) [x] $5', ran('b special'));
});
it(\`is \${dynamic}\`, ran('dynamic'));
`,
	);
	for (const [project, header] of [
		['jest-project', ''],
		['vitest-project', "import { it } from 'vitest';\n"],
	]) {
		write(
			`${project}/logs.test.js`,
			`${header}it('logs', () => { console.log('HELLO from the test'); });\n`,
		);
	}

	write(
		'node-project/skipped.test.mjs',
		`import { it } from 'node:test';
it('runs', () => {});
it.skip('is skipped', () => {});
it.todo('is a todo');
it('fails but is a todo', { todo: true }, () => { throw new Error('later'); });
`,
	);
	write('node-project/lib/add.mjs', 'export const add = (a, b) => a + b;\n');
	write(
		'node-project/lib/add.test.mjs',
		`import { it } from 'node:test';
import { add } from './add.mjs';
it('adds', () => { add(1, 2); });
`,
	);

	const expectDiffs = `
it('object', () => { expect({ a: 'y', b: [1] }).toEqual({ a: 'x', b: [1] }); });
it('string', () => { expect('line\\na').toBe('line\\nb'); });
it('negated', () => { expect({ a: 1 }).not.toEqual({ a: 1 }); });
it('error', () => { throw new Error('boom'); });
`;
	write('jest-project/diff.test.js', expectDiffs);
	write(
		'vitest-project/diff.test.js',
		`import { expect, it } from 'vitest';${expectDiffs}`,
	);
	write(
		'node-project/diff.test.mjs',
		`import assert from 'node:assert/strict';
import { it } from 'node:test';
it('object', () => { assert.deepEqual({ a: 'y', b: [1] }, { a: 'x', b: [1] }); });
it('string', () => { assert.equal('line\\na', 'line\\nb'); });
it('negated', () => { assert.notDeepEqual({ a: 1 }, { a: 1 }); });
it('error', () => { throw new Error('boom'); });
`,
	);
};

useWorkspace(addFixtures);

describe.each([
	['jest', 'jest-project'],
	['vitest', 'vitest-project'],
])('Test Explorer runs of %s', (_framework, project) => {
	const file = `${project}/names.test.js`;

	it('reports each test of a whole file', async () => {
		const controller = new TestController('e2e', 'e2e');
		const outcome = await runTests(controller, [discover(controller, file)]);

		withLogs(() => {
			expect(outcome.passed).toEqual([...SPECIAL_NAMES, 'plain'].sort());
			expect(outcome.failed).toEqual(['fails']);
			expect(outcome.messages[0]).toMatch(/expected.*2/is);
		});
	});

	it('runs only the selected tests with special names', async () => {
		const controller = new TestController('e2e', 'e2e');
		const fileItem = discover(controller, file);
		const outcome = await runTests(
			controller,
			SPECIAL_NAMES.map((name) => findTest(fileItem, name)),
		);

		withLogs(() => {
			expect(outcome.passed).toEqual([...SPECIAL_NAMES].sort());
			expect(outcome.failed).toEqual([]);
		});
	});

	it.each(SPECIAL_NAMES)('runs the single test %s', async (name) => {
		const controller = new TestController('e2e', 'e2e');
		const outcome = await runTests(controller, [
			findTest(discover(controller, file), name),
		]);

		withLogs(() => {
			expect(outcome.passed).toEqual([name]);
			expect(outcome.failed).toEqual([]);
		});
	});
});

describe.each([
	['jest', 'jest-project'],
	['vitest', 'vitest-project'],
])('Test Explorer runs of %s in two files', (_framework, project) => {
	it.each([
		['its real path', () => root],
		['a symlink', () => linkedRoot],
	])(
		'keeps namesakes apart in a workspace opened through %s',
		async (_, getRoot) => {
			openWorkspace(getRoot());
			const controller = new TestController('e2e', 'e2e');
			const outcome = await runTests(controller, [
				findTest(discover(controller, `${project}/names.test.js`), 'plain'),
				findTest(discover(controller, `${project}/other.test.js`), 'plain'),
			]);

			withLogs(() => {
				expect(outcome.passedInFiles).toEqual(['names.test.js > plain']);
				expect(outcome.failedInFiles).toEqual(['other.test.js > plain']);
			});
		},
	);
});

describe('Test Explorer runs grouped by suite', () => {
	/** The top-level items of a file, as the Test Explorer shows them. */
	const discoverSuites = (controller: TestController, file: string) => {
		settings['jestrunner.testExplorerGrouping'] = 'suite';
		const filePath = path.join(root, file);
		getTestTree(controller as any).listFile(
			new WorkspaceFolder(Uri.file(root)) as any,
			filePath,
		);
		const link = (item: TestItem) =>
			item.children.forEach((child) => {
				child.parent = item;
				link(child);
			});
		const items = getSuiteItemsOfFile(
			controller as any,
			filePath,
		) as unknown as TestItem[];
		items.forEach(link);
		return items;
	};

	it.each(['jest-project', 'vitest-project'])(
		'keeps suites of the same title in two files of %s apart',
		async (project) => {
			const controller = new TestController('e2e', 'e2e');
			const [names] = discoverSuites(controller, `${project}/names.test.js`);
			const [other] = discoverSuites(controller, `${project}/other.test.js`);
			expect(names.label).toBe(other.label);

			const single = await runTests(controller, [
				findTest(names, 'plain'),
				findTest(other, 'plain'),
			]);
			const whole = await runTests(controller, [names]);

			withLogs(() => {
				expect(single.passedInFiles).toEqual(['names.test.js > plain']);
				expect(single.failedInFiles).toEqual(['other.test.js > plain']);
				expect(whole.passed).toEqual([...SPECIAL_NAMES, 'plain'].sort());
				expect(whole.failed).toEqual(['fails']);
			});
		},
	);

	it('runs only the selected node:test suite', async () => {
		const ranFile = path.join(root, 'node-project/ran.txt');
		fs.rmSync(ranFile, { force: true });
		const controller = new TestController('e2e', 'e2e');
		const [suiteA] = discoverSuites(controller, 'node-project/names.test.mjs');

		const outcome = await runTests(controller, [suiteA]);

		withLogs(() => {
			expect(readIfExists(ranFile)).toBe('a works;');
			expect(outcome.passed).toEqual(['works']);
		});
	});
});

describe.each([
	['jest', 'jest-project/logs.test.js', 'HELLO from the test'],
	['vitest', 'vitest-project/logs.test.js', 'HELLO from the test'],
	['node:test', 'node-project/names.test.mjs', 'log of a works'],
])('Test Explorer output of %s', (_framework, file, expected) => {
	it('shows the output without the reports meant for parsing', async () => {
		const controller = new TestController('e2e', 'e2e');
		const { output } = await runTests(controller, [discover(controller, file)]);

		withLogs(() => {
			expect(output).toContain(expected);
			expect(output).not.toContain('@@JTR');
			expect(output).not.toContain('"numTotalTests"');
			expect(output).not.toMatch(/[^\r]\n/);
		});
	});
});

describe.each([
	['jest', 'jest-project/diff.test.js', "a: 'x'"],
	['vitest', 'vitest-project/diff.test.js', '"a": "x"'],
	['node:test', 'node-project/diff.test.mjs', "a: 'x'"],
])('Test Explorer diffs of %s', (_framework, file, expected) => {
	it('shows expected and actual value of a failed comparison only', async () => {
		const controller = new TestController('e2e', 'e2e');
		const { failures } = await runTests(controller, [
			discover(controller, file),
		]);

		withLogs(() => {
			expect(failures.object.expectedOutput).toContain(expected);
			expect(failures.object.actualOutput).toContain(
				expected.replace('x', 'y'),
			);
			expect(failures.object.message).toBeTruthy();
			expect(failures.string).toMatchObject({
				expectedOutput: 'line\nb',
				actualOutput: 'line\na',
			});
			for (const name of ['negated', 'error']) {
				expect(failures[name].message).toBeTruthy();
				expect(failures[name].expectedOutput).toBeUndefined();
			}
		});
	});
});

describe('Test Explorer runs of vitest', () => {
	it('leave no report in the project', async () => {
		const controller = new TestController('e2e', 'e2e');
		const report = path.join(root, 'vitest-project/.vitest');
		fs.rmSync(report, { recursive: true, force: true });
		await runTests(controller, [
			discover(controller, 'vitest-project/logs.test.js'),
		]);

		expect(fs.existsSync(report)).toBe(false);
	});
});

describe('Test Explorer runs of node:test', () => {
	const file = 'node-project/names.test.mjs';
	const ranFile = () => path.join(root, 'node-project/ran.txt');
	const itemOf = (fileItem: TestItem, id: string) => {
		const found: TestItem[] = [];
		const search = (item: TestItem) => {
			if (item.id.endsWith(id)) found.push(item);
			item.children.forEach(search);
		};
		search(fileItem);
		return found[0];
	};

	beforeEach(() => fs.rmSync(ranFile(), { force: true }));

	it.each([
		['a namesake in another describe block', [':a works'], 'a works;'],
		['a special name', [':b (done) [x] $5'], 'b special;'],
		['two tests', [':a works', ':b works twice'], 'a works;b works twice;'],
	])('runs only the selected tests: %s', async (_, ids, ran) => {
		const controller = new TestController('e2e', 'e2e');
		const fileItem = discover(controller, file);
		const outcome = await runTests(
			controller,
			ids.map((id) => itemOf(fileItem, id)),
		);

		withLogs(() => {
			expect(readIfExists(ranFile())).toBe(ran);
			expect(outcome.passed).toHaveLength(ids.length);
		});
	});

	it('reports skipped and todo tests as skipped', async () => {
		const controller = new TestController('e2e', 'e2e');
		const outcome = await runTests(controller, [
			discover(controller, 'node-project/skipped.test.mjs'),
		]);

		withLogs(() => {
			expect(outcome).toMatchObject({
				passed: ['runs'],
				failed: [],
				skipped: ['fails but is a todo', 'is a todo', 'is skipped'],
			});
		});
	});

	it('shows coverage without leaving the report in the project', async () => {
		const controller = new TestController('e2e', 'e2e');
		const { coveredFiles } = await runTests(
			controller,
			[discover(controller, 'node-project/lib/add.test.mjs')],
			undefined,
			true,
		);

		withLogs(() => {
			expect(coveredFiles).toEqual(['add.mjs']);
			expect(fs.existsSync(path.join(root, 'node-project/lcov.info'))).toBe(
				false,
			);
		});
	});

	it('does not filter the run of a whole file by name', async () => {
		const controller = new TestController('e2e', 'e2e');
		await runTests(controller, [discover(controller, file)]);

		withLogs(() => {
			expect(readIfExists(ranFile())).toBe(
				'a works;b works;b works twice;b special;dynamic;',
			);
			expect(logs.join('\n')).not.toContain('--test-name-pattern');
		});
	});
});

describe('Test Explorer runs of jest', () => {
	describe('through the npm shim of a custom command', () => {
		// On Windows the shim is jest.cmd, which only runs through cmd.exe.
		beforeEach(() => {
			settings['jestrunner.jestCommand'] =
				`"${path.join(root, 'node_modules', '.bin', 'jest')}"`;
		});

		it('runs the selected tests with special names', async () => {
			const controller = new TestController('e2e', 'e2e');
			const fileItem = discover(controller, 'jest-project/names.test.js');
			const outcome = await runTests(
				controller,
				SPECIAL_NAMES.map((name) => findTest(fileItem, name)),
			);

			withLogs(() => {
				expect(outcome.passed).toEqual([...SPECIAL_NAMES].sort());
				expect(outcome.failed).toEqual([]);
			});
		});

		it.each([
			['the npm shim', undefined],
			['an npm script', 'npm test --'],
		])('kills the runner started by %s on cancel', async (_, command) => {
			if (command) settings['jestrunner.jestCommand'] = command;
			const pidFile = path.join(root, 'slow.pid');
			fs.rmSync(pidFile, { force: true });
			const controller = new TestController('e2e', 'e2e');
			const test = findTest(
				discover(controller, 'jest-project/slow.test.js'),
				'sleeps',
			);
			const cancellation = new CancellationTokenSource();

			const running = runTests(controller, [test], cancellation.token);
			const pid = Number(await waitFor(() => readIfExists(pidFile)));
			cancellation.cancel();
			const outcome = await running;

			withLogs(() => {
				expect(outcome.skipped).toEqual(['sleeps']);
			});
			// The test process sits below cmd.exe on Windows.
			await waitFor(() => !isRunning(pid));
		});
	});
});
