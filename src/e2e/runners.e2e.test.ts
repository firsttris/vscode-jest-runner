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
} from '../test/__mocks__/vscode';
import {
	addJestAndVitestProjects,
	discover,
	findTest,
	isRunning,
	linkedRoot,
	openWorkspace,
	readIfExists,
	root,
	runTests,
	SPECIAL_NAMES,
	settings,
	useWorkspace,
	waitFor,
	withLogs,
} from './support';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

useWorkspace(addJestAndVitestProjects);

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

		it('kills the runner when the run is cancelled', async () => {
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
