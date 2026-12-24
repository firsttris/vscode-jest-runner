/**
 * The same checks for every framework besides Jest and Vitest: a whole file
 * and one selected test through the Test Explorer, and the terminal command
 * of the "Run" CodeLens.
 */
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { TestController } from '../test/__mocks__/vscode';
import { TestRunnerConfig } from '../testRunnerConfig';
import {
	buildTerminalCommand,
	discover,
	findTest,
	root,
	runInShell,
	runTests,
	SHELLS,
	useWorkspace,
	withLogs,
	write,
} from './support';

export interface FrameworkFixture {
	/** Name the extension detects. */
	framework: string;
	/** Files of the project, by path relative to it. */
	files: Record<string, string>;
	/** The one of `files` with the tests of `testFile()`. */
	testFile: string;
	/** Name pattern of "adds numbers", unless it is in a describe block. */
	testNamePattern?: string;
	/**
	 * Why a whole file with a failing test is not reported per test yet. The
	 * check then has to fail, so it demands its removal once that is fixed.
	 */
	wholeFileGap?: string;
	/** Program that must be on the PATH, for runtimes npm does not install. */
	runtime?: string;
	/** Output of a terminal run in which only the selected test ran. */
	onePassed: RegExp;
}

/**
 * One passing test on its own, one passing and one failing in a describe
 * block. The names share no words, so a loose name filter cannot hide.
 */
export const testFile = (header: string) => `${header}
it('stands alone', () => {});
describe('math', () => {
	it('adds numbers', () => {
		expect(1 + 1).toBe(2);
	});
	it('fails', () => {
		expect(1).toBe(2);
	});
});
`;

const isInstalled = (runtime: string) =>
	// A shell on Windows, as the program may be a .cmd shim.
	spawnSync(runtime, ['--version'], { shell: process.platform === 'win32' })
		.status === 0;

export const describeFramework = ({
	framework,
	files,
	testFile: testFileName,
	testNamePattern = 'math adds numbers',
	wholeFileGap,
	runtime,
	onePassed,
}: FrameworkFixture) => {
	if (runtime && !isInstalled(runtime)) {
		// CI installs every runtime: a missing one must not pass as skipped.
		if (process.env.CI) {
			it(`finds ${runtime}`, () => {
				throw new Error(`${runtime} is not on the PATH, but CI must have it`);
			});
			return;
		}
		it.skip(`${framework}: skipped, "${runtime}" is not on the PATH`, () => {});
		console.warn(
			`Skipping the ${framework} tests: no "${runtime}" on the PATH`,
		);
		return;
	}

	const project = `${framework}-project`;
	const file = `${project}/${testFileName}`;

	useWorkspace(() => {
		for (const [name, content] of Object.entries(files)) {
			write(`${project}/${name}`, content);
		}
	});

	it('is detected', () => {
		expect(new TestRunnerConfig().getTestFramework(path.join(root, file))).toBe(
			framework,
		);
	});

	const itWholeFile = wholeFileGap ? it.failing : it;
	itWholeFile(
		`reports each test of a whole file${wholeFileGap ? ` (known gap: ${wholeFileGap})` : ''}`,
		async () => {
			const controller = new TestController('e2e', 'e2e');
			const outcome = await runTests(controller, [discover(controller, file)]);

			withLogs(() => {
				expect(outcome).toMatchObject({
					passed: ['adds numbers', 'stands alone'],
					failed: ['fails'],
					skipped: [],
					errored: [],
				});
			});
		},
	);

	it.each([
		['passed', 'adds numbers'],
		['failed', 'fails'],
	] as const)('reports a selected test as %s', async (status, name) => {
		const controller = new TestController('e2e', 'e2e');
		const outcome = await runTests(controller, [
			findTest(discover(controller, file), name),
		]);

		withLogs(() => {
			expect(outcome).toMatchObject({
				passed: [],
				failed: [],
				skipped: [],
				errored: [],
				[status]: [name],
			});
		});
	});

	it.each(SHELLS)('runs one test in the terminal ($name)', async (shell) => {
		const { command, cwd } = buildTerminalCommand(
			shell,
			path.join(root, file),
			testNamePattern,
		);
		const { code, output } = await runInShell(shell, command, cwd);

		withLogs(() => {
			expect({ command, output }).toEqual({
				command,
				output: expect.stringMatching(onePassed),
			});
			expect(code).toBe(0);
		});
	});
};
