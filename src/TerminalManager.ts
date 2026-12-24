import * as vscode from 'vscode';

export interface TerminalCommandOptions {
	framework?: string;
	cwd?: string;
	env?: Record<string, string>;
	preserveEditorFocus?: boolean;
}

interface ManagedTerminal {
	terminal: vscode.Terminal;
	/** Name, cwd and env: what a terminal cannot change once created. */
	key: string;
	lastCommand: string;
	watching: boolean;
	/** Whether the shell reported the start of `lastCommand`. */
	started: boolean;
}

/** Terminals kept for reuse; those with a watch do not count. */
const MAX_REUSABLE_TERMINALS = 5;

const QUOTED = /'[^']*'|"[^"]*"/g;
const WATCH_FLAG = /\s--watch(?:All|-hmr)?(?:=(?!false\b)\S*)?(?=\s|$)/;
const VITEST_WATCH_FLAG = /\s-w(?=\s|$)/;

/** Whether `command` keeps running until the user ends it. */
function isWatchCommand(command: string, framework?: string): boolean {
	// Test names are quoted and may contain anything.
	const flags = command.replace(QUOTED, '');
	return (
		WATCH_FLAG.test(flags) ||
		// For Jest, -w is the number of workers.
		(framework === 'vitest' && VITEST_WATCH_FLAG.test(flags))
	);
}

export class TerminalManager {
	/** Least recently used first. */
	private terminals: ManagedTerminal[] = [];
	private disposables: vscode.Disposable[] = [];

	constructor() {
		this.setup();
	}

	/**
	 * Runs `command` in a terminal of the same name, cwd and env, or in a new
	 * one. A terminal with a watch is left alone: text sent to it would be
	 * read as key presses by the watch.
	 */
	public async runCommand(
		command: string,
		options: TerminalCommandOptions,
	): Promise<void> {
		const { framework, cwd, env, preserveEditorFocus } = options;
		const name = framework ?? 'jest';
		const key = JSON.stringify([name, cwd, env]);
		const matching = this.terminals.filter((entry) => entry.key === key);

		const sameWatch = matching.find(
			(entry) =>
				entry.watching && entry.started && entry.lastCommand === command,
		);
		if (sameWatch) {
			sameWatch.terminal.show(preserveEditorFocus);
			return;
		}

		const reusable = matching.find((entry) => !entry.watching);
		const terminal =
			reusable?.terminal ?? vscode.window.createTerminal({ name, cwd, env });

		// Before the first await, so that a run started meanwhile sees it.
		this.terminals = this.terminals.filter((entry) => entry !== reusable);
		this.terminals.push({
			terminal,
			key,
			lastCommand: command,
			watching: isWatchCommand(command, framework),
			started: false,
		});
		this.disposeSurplusTerminals();

		await terminal.processId;
		terminal.show(preserveEditorFocus);
		terminal.sendText(command);
	}

	private disposeSurplusTerminals(): void {
		const reusable = this.terminals.filter((entry) => !entry.watching);
		const surplus = reusable.slice(
			0,
			Math.max(0, reusable.length - MAX_REUSABLE_TERMINALS),
		);
		this.terminals = this.terminals.filter((entry) => !surplus.includes(entry));
		for (const { terminal } of surplus) {
			terminal.dispose();
		}
	}

	private setup(): void {
		const find = (terminal: vscode.Terminal) =>
			this.terminals.find((entry) => entry.terminal === terminal);

		this.disposables.push(
			vscode.window.onDidCloseTerminal((closed) => {
				this.terminals = this.terminals.filter(
					(entry) => entry.terminal !== closed,
				);
			}),
			// Only fired with shell integration. Without it a watch counts as
			// running until its terminal is closed.
			vscode.window.onDidStartTerminalShellExecution(({ terminal }) => {
				const entry = find(terminal);
				if (entry) entry.started = true;
			}),
			vscode.window.onDidEndTerminalShellExecution(({ terminal }) => {
				const entry = find(terminal);
				// Not started yet: an earlier command ended, not the watch.
				if (entry?.started) entry.watching = false;
			}),
		);
	}

	public dispose(): void {
		this.disposables.forEach((d) => void d.dispose());
		this.disposables = [];
		const terminals = this.terminals;
		this.terminals = [];
		for (const { terminal } of terminals) {
			terminal.dispose();
		}
	}
}
