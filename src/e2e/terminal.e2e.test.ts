/**
 * The commands the CodeLens sends to the terminal, run for real in the
 * shells a VS Code terminal may use: each quotes special test names in its
 * own way.
 */
import * as path from 'node:path';
import { escapeRegExp } from '../utils/TestNameUtils';
import {
	addJestAndVitestProjects,
	buildTerminalCommand,
	root,
	runInShell,
	SHELLS,
	SPECIAL_NAMES,
	useWorkspace,
	withLogs,
} from './support';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

useWorkspace(addJestAndVitestProjects);

describe.each(SHELLS)('Terminal commands in $name', (shell) => {
	it.each([
		...SPECIAL_NAMES.map((name) => ['jest', name]),
		...SPECIAL_NAMES.map((name) => ['vitest', name]),
	])('runs the %s test %s', async (framework, name) => {
		const file = path.join(root, `${framework}-project`, 'names.test.js');
		// As the "Run" CodeLens of the test builds it.
		const { command, cwd } = buildTerminalCommand(
			shell,
			file,
			escapeRegExp(`names ${name}`),
		);

		const { code, output } = await runInShell(shell, command, cwd);

		withLogs(() => {
			expect({ command, output }).toEqual({
				command,
				// Jest: "Tests: 6 skipped, 1 passed", Vitest: "Tests 1 passed | 6 skipped"
				output: expect.stringMatching(/Tests:?\s+(\d+ skipped, )?1 passed/),
			});
			expect(code).toBe(0);
		});
	});
});
