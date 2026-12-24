import * as vscode from 'vscode';
import { TerminalManager } from '../TerminalManager';

jest.mock('vscode');

describe('TerminalManager', () => {
	let terminalManager: TerminalManager;
	let mockTerminal: {
		show: jest.Mock;
		sendText: jest.Mock;
		dispose: jest.Mock;
		processId: Promise<number>;
	};
	let closeTerminalCallback: ((terminal: any) => void) | null = null;

	beforeEach(() => {
		mockTerminal = {
			show: jest.fn(),
			sendText: jest.fn(),
			dispose: jest.fn(),
			processId: Promise.resolve(12345),
		};

		(vscode.window.createTerminal as jest.Mock) = jest
			.fn()
			.mockReturnValue(mockTerminal);
		(vscode.window.onDidCloseTerminal as jest.Mock) = jest.fn((callback) => {
			closeTerminalCallback = callback;
			return { dispose: jest.fn() };
		});

		terminalManager = new TerminalManager();
	});

	afterEach(() => {
		terminalManager.dispose();
		closeTerminalCallback = null;
	});

	describe('runCommand', () => {
		it('should create a new terminal and run command', async () => {
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				cwd: '/project',
			});

			expect(vscode.window.createTerminal).toHaveBeenCalledWith({
				name: 'jest',
				cwd: '/project',
				env: undefined,
			});
			expect(mockTerminal.show).toHaveBeenCalledWith(undefined);
			expect(mockTerminal.sendText).toHaveBeenCalledWith('npm test');
		});

		it('should name the terminal after any other framework', async () => {
			await terminalManager.runCommand('bun test', { framework: 'bun' });

			expect(vscode.window.createTerminal).toHaveBeenCalledWith(
				expect.objectContaining({ name: 'bun' }),
			);
		});

		it('should create vitest terminal for vitest framework', async () => {
			await terminalManager.runCommand('npx vitest', {
				framework: 'vitest',
				cwd: '/project',
			});

			expect(vscode.window.createTerminal).toHaveBeenCalledWith({
				name: 'vitest',
				cwd: '/project',
				env: undefined,
			});
		});

		it('should reuse existing terminal for same framework', async () => {
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				cwd: '/project',
			});
			await terminalManager.runCommand('npm test -- file.test.ts', {
				framework: 'jest',
				cwd: '/project',
			});

			expect(vscode.window.createTerminal).toHaveBeenCalledTimes(1);
			expect(mockTerminal.sendText).toHaveBeenCalledTimes(2);
		});

		it('should create new terminal when framework changes', async () => {
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				cwd: '/project',
			});
			await terminalManager.runCommand('npx vitest', {
				framework: 'vitest',
				cwd: '/project',
			});

			expect(vscode.window.createTerminal).toHaveBeenCalledTimes(2);
			expect(mockTerminal.dispose).not.toHaveBeenCalled();
		});

		it('should create new terminal when cwd changes', async () => {
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				cwd: '/project1',
			});
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				cwd: '/project2',
			});

			expect(vscode.window.createTerminal).toHaveBeenCalledTimes(2);
			expect(mockTerminal.dispose).not.toHaveBeenCalled();
		});

		it('should create new terminal when env changes', async () => {
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				env: { NODE_ENV: 'test' },
			});
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				env: { NODE_ENV: 'development' },
			});

			expect(vscode.window.createTerminal).toHaveBeenCalledTimes(2);
		});

		it('should pass preserveEditorFocus to terminal.show', async () => {
			await terminalManager.runCommand('npm test', {
				framework: 'jest',
				preserveEditorFocus: true,
			});

			expect(mockTerminal.show).toHaveBeenCalledWith(true);
		});

		it('should pass env to terminal', async () => {
			const env = { NODE_ENV: 'test', DEBUG: 'true' };
			await terminalManager.runCommand('npm test', { framework: 'jest', env });

			expect(vscode.window.createTerminal).toHaveBeenCalledWith({
				name: 'jest',
				cwd: undefined,
				env,
			});
		});
	});

	describe('several terminals', () => {
		let terminals: Array<typeof mockTerminal>;
		let fire: Record<'start' | 'end', (terminal: unknown) => void>;

		beforeEach(() => {
			terminals = [];
			(vscode.window.createTerminal as jest.Mock).mockImplementation(() => {
				const terminal = {
					show: jest.fn(),
					sendText: jest.fn(),
					dispose: jest.fn(),
					processId: Promise.resolve(1),
				};
				terminals.push(terminal);
				return terminal;
			});

			const handlers: Record<string, (event: any) => void> = {};
			(vscode.window.onDidStartTerminalShellExecution as jest.Mock) = jest.fn(
				(callback) => {
					handlers.start = callback;
					return { dispose: jest.fn() };
				},
			);
			(vscode.window.onDidEndTerminalShellExecution as jest.Mock) = jest.fn(
				(callback) => {
					handlers.end = callback;
					return { dispose: jest.fn() };
				},
			);
			fire = {
				start: (terminal) => handlers.start({ terminal }),
				end: (terminal) => handlers.end({ terminal }),
			};
			terminalManager = new TerminalManager();
		});

		const run = (command: string, cwd = '/a', framework = 'jest') =>
			terminalManager.runCommand(command, { framework, cwd });

		it('goes back to the matching terminal instead of a new one', async () => {
			await run('jest a', '/a');
			await run('jest b', '/b');
			await run('jest a2', '/a');

			expect(terminals).toHaveLength(2);
			expect(terminals[0].sendText.mock.calls).toEqual([
				['jest a'],
				['jest a2'],
			]);
			expect(terminals[1].dispose).not.toHaveBeenCalled();
		});

		it('disposes the least recently used terminal above the limit', async () => {
			for (const cwd of ['/1', '/2', '/3', '/4', '/5']) await run('jest', cwd);
			await run('jest', '/1');
			await run('jest', '/6');

			const disposed = terminals.map((t) => t.dispose.mock.calls.length);
			expect(disposed).toEqual([0, 1, 0, 0, 0, 0]);
		});

		it.each([
			['jest a --watch', 'jest'],
			['jest a --watchAll', 'jest'],
			['jest a --watchAll=true', 'jest'],
			['vitest a -w', 'vitest'],
			['deno test --watch-hmr a', 'deno'],
		])('does not type into or dispose the watch of %s', async (watch, fw) => {
			await run(watch, '/a', fw);
			await run('next', '/a', fw);
			for (const cwd of ['/1', '/2', '/3', '/4', '/5', '/6'])
				await run('jest', cwd);

			expect(terminals[0].sendText.mock.calls).toEqual([[watch]]);
			expect(terminals[0].dispose).not.toHaveBeenCalled();
			expect(terminals[1].sendText).toHaveBeenCalledWith('next');
		});

		it.each([
			['jest a -w 2', 'jest'],
			['jest a --watch=false', 'jest'],
			["jest a -t 'has --watch flag'", 'jest'],
			['jest a -t "has --watch flag"', 'jest'],
		])('does not take %s for a watch', async (command, fw) => {
			await run(command, '/a', fw);
			await run('next', '/a', fw);

			expect(terminals).toHaveLength(1);
		});

		it('keeps two quick runs apart when the first one watches', async () => {
			await Promise.all([run('jest a --watch'), run('jest b')]);

			expect(terminals).toHaveLength(2);
			expect(terminals[0].sendText.mock.calls).toEqual([['jest a --watch']]);
		});

		it('reuses the terminal once the shell reports the end of the watch', async () => {
			await run('jest a --watch');
			fire.start(terminals[0]);
			fire.end(terminals[0]);
			await run('jest b');

			expect(terminals).toHaveLength(1);
		});

		it('does not take the end of an earlier command for the end of the watch', async () => {
			await run('jest a');
			fire.start(terminals[0]);
			await run('jest a --watch');
			fire.end(terminals[0]);
			fire.start(terminals[0]);
			await run('jest b');

			expect(terminals).toHaveLength(2);
		});

		it('shows a watch that is known to run instead of starting it twice', async () => {
			await run('jest a --watch');
			fire.start(terminals[0]);
			await run('jest a --watch');

			expect(terminals).toHaveLength(1);
			expect(terminals[0].sendText).toHaveBeenCalledTimes(1);
			expect(terminals[0].show).toHaveBeenCalledTimes(2);
		});

		it('disposes all terminals, watching or not', async () => {
			await run('jest a --watch');
			await run('jest b', '/b');
			terminalManager.dispose();

			for (const terminal of terminals)
				expect(terminal.dispose).toHaveBeenCalledTimes(1);
		});
	});

	describe('terminal close handling', () => {
		it('should clean up reference when terminal is closed by user', async () => {
			await terminalManager.runCommand('npm test', { framework: 'jest' });

			// Simulate terminal close
			closeTerminalCallback?.(mockTerminal);

			// Should create new terminal on next command
			await terminalManager.runCommand('npm test', { framework: 'jest' });

			expect(vscode.window.createTerminal).toHaveBeenCalledTimes(2);
		});

		it('should not clean up when different terminal is closed', async () => {
			await terminalManager.runCommand('npm test', { framework: 'jest' });

			// Simulate different terminal close
			closeTerminalCallback?.({ name: 'other' });

			// Should reuse existing terminal
			await terminalManager.runCommand('npm test', { framework: 'jest' });

			expect(vscode.window.createTerminal).toHaveBeenCalledTimes(1);
		});
	});

	describe('dispose', () => {
		it('should dispose terminal and clean up', async () => {
			await terminalManager.runCommand('npm test', { framework: 'jest' });

			terminalManager.dispose();

			expect(mockTerminal.dispose).toHaveBeenCalled();
		});

		it('should handle dispose when no terminal exists', () => {
			expect(() => terminalManager.dispose()).not.toThrow();
		});
	});
});
