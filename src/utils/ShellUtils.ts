import { existsSync } from 'node:fs';
import { win32 } from 'node:path';
import { parse } from 'shell-quote';
import { isWindows } from './PathUtils';

export function stripAnsi(str: string): string {
	// biome-ignore lint/suspicious/noControlCharactersInRegex: matching the ESC character is the point
	return str.replace(/\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, '');
}

/**
 * shell-quote follows POSIX rules, where a backslash escapes the next
 * character. On Windows it separates path segments (`node .\bin\jest.js`),
 * so outside single quotes (where POSIX keeps it literal) it is escaped to
 * survive parsing. `$` is escaped the same way: Windows shells do not expand
 * `$name`, but shell-quote would replace it with an empty string.
 */
function escapeWindowsLiterals(command: string): string {
	let quote: string | undefined;
	let escaped = '';
	for (const char of command) {
		if (char === quote) {
			quote = undefined;
		} else if (!quote && (char === "'" || char === '"')) {
			quote = char;
		}
		escaped +=
			(char === '\\' || char === '$') && quote !== "'" ? `\\${char}` : char;
	}
	return escaped;
}

export function parseShellCommand(command: string): string[] {
	const entries = parse(isWindows() ? escapeWindowsLiterals(command) : command);
	const args: string[] = [];

	for (const entry of entries) {
		if (typeof entry === 'string') {
			args.push(entry);
		} else if ('op' in entry) {
			if (entry.op === 'glob') {
				args.push(entry.pattern);
			} else {
				args.push(entry.op);
			}
		}
	}
	return args;
}

export function parseCommandAndEnv(command: string): {
	env: Record<string, string>;
	executable: string;
	args: string[];
} {
	const parts = parseShellCommand(command);
	const env: Record<string, string> = {};
	let executable = '';
	const args: string[] = [];

	let i = 0;
	// Consume leading env vars
	for (; i < parts.length; i++) {
		const part = parts[i];
		const match = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)=(.*)$/);
		if (match) {
			env[match[1]] = match[2];
		} else {
			break;
		}
	}

	if (i < parts.length) {
		executable = parts[i];
		i++;
	}

	// Remaining parts are args
	for (; i < parts.length; i++) {
		args.push(parts[i]);
	}

	return { env, executable, args };
}

function unquoteShellArg(arg: string): string {
	if (arg.length < 2) {
		return arg;
	}

	const first = arg[0];
	const last = arg[arg.length - 1];
	if ((first !== '"' && first !== "'" && first !== '`') || first !== last) {
		return arg;
	}

	let inner = arg.substring(1, arg.length - 1);

	if (first === '"') {
		inner = inner.replace(/""/g, '"');
	}

	if (first === "'") {
		inner = inner.replace(/'\\''/g, "'");
	}

	return inner;
}

export function normalizeArgsForNonShellSpawn(args: string[]): string[] {
	return args.map(unquoteShellArg);
}

const WINDOWS_DIRECT_EXTENSIONS = ['.com', '.exe'];
const WINDOWS_SCRIPT_EXTENSIONS = ['.cmd', '.bat'];

/**
 * Whether `executable` has to be started through cmd.exe on Windows.
 *
 * Without a shell, Windows only finds .exe and .com files, so npm-style shims
 * such as npx.cmd, yarn.cmd or pnpm.cmd fail with ENOENT (and Node >= 20.12
 * refuses to spawn .cmd/.bat files without a shell at all).
 *
 * Deliberately conservative: only a .cmd/.bat that is found while no
 * .exe/.com is switches to the shell. Anything else is spawned directly,
 * exactly as before, so commands that already worked keep their behavior.
 */
export function needsWindowsShell(
	executable: string,
	env: NodeJS.ProcessEnv,
	cwd: string,
): boolean {
	const extension = win32.extname(executable).toLowerCase();
	if (extension) {
		return WINDOWS_SCRIPT_EXTENSIONS.includes(extension);
	}

	// A copied env may hold the path under several spellings (Path, PATH),
	// and entries may be quoted.
	const pathDirs = Object.keys(env)
		.filter((key) => key.toUpperCase() === 'PATH')
		.flatMap((key) => (env[key] ?? '').split(';'))
		.map((dir) => dir.trim().replace(/^"(.*)"$/, '$1'))
		.filter(Boolean);
	const searchDirs = /[\\/]/.test(executable) ? [''] : ['', ...pathDirs];

	const existsWith = (extensions: string[]) =>
		searchDirs.some((dir) =>
			extensions.some((ext) =>
				existsSync(win32.resolve(cwd, dir, `${executable}${ext}`)),
			),
		);

	return (
		!existsWith(WINDOWS_DIRECT_EXTENSIONS) &&
		existsWith(WINDOWS_SCRIPT_EXTENSIONS)
	);
}

type TerminalShell = 'windows-powershell' | 'pwsh' | 'cmd' | 'posix';

function getTerminalShell(shellPath: string): TerminalShell | undefined {
	const name = win32
		.basename(shellPath)
		.toLowerCase()
		.replace(/\.exe$/, '');
	if (name === 'powershell') return 'windows-powershell';
	if (name === 'pwsh') return 'pwsh';
	if (name === 'cmd') return 'cmd';
	if (['bash', 'sh', 'zsh', 'fish', 'git-bash'].includes(name)) return 'posix';
	return undefined;
}

const WINDOWS_QUOTED_ARG = /^"((?:[^"]|"")*)"$/s;

function escapeForLegacyPowerShell(value: string): string {
	const escaped = value.replace(/(\\*)"/g, '$1$1\\"');
	// The closing quote PowerShell adds must not be escaped either.
	return /\s/.test(value) ? escaped.replace(/(\\+)$/, '$1$1') : escaped;
}

/**
 * Re-quotes the args that quote() wrapped in double quotes on Windows for
 * the shell of the integrated terminal: PowerShell and Git Bash expand `$`
 * (and PowerShell backticks) inside double quotes, and cmd.exe `%VAR%`.
 * Other args (e.g. user-provided run options) are left as they are.
 */
export function quoteArgsForTerminal(
	args: string[],
	shellPath: string | undefined,
): string[] {
	const shell = isWindows() && shellPath && getTerminalShell(shellPath);
	if (!shell) {
		return args;
	}

	return args.map((arg) => {
		const match = WINDOWS_QUOTED_ARG.exec(arg);
		if (!match) return arg;

		const value = match[1].replace(/""/g, '"');
		if (shell === 'windows-powershell' || shell === 'pwsh') {
			// Windows PowerShell (5.1) passes an argument to native programs
			// in quotes when it holds whitespace, but does not escape the
			// quotes inside it for the C runtime; PowerShell 7.3+ does.
			const nativeValue =
				shell === 'windows-powershell'
					? escapeForLegacyPowerShell(value)
					: value;
			// Single quotes are literal; PowerShell also treats typographic
			// single quotes as delimiters, so those are doubled too.
			return `'${nativeValue.replace(/['‘’‚‛]/g, '$&$&')}'`;
		}
		if (shell === 'posix') {
			return `'${value.replace(/'/g, "'\\''")}'`;
		}
		return quoteForCmd(value);
	});
}

/**
 * The command line for the integrated terminal. Git Bash rewrites arguments
 * of native programs that start with a slash to Windows paths, which breaks a
 * name filter such as Deno's `/^adds$/`, so that is turned off when one of the
 * args quoted by quote() does. It stays on otherwise, as a custom command may
 * rely on it (`node /c/tools/jest.js`).
 */
export function toTerminalCommand(
	command: string,
	args: string[],
	shellPath: string | undefined,
): string {
	const commandLine = [command, ...quoteArgsForTerminal(args, shellPath)].join(
		' ',
	);
	const isRewritten =
		isWindows() &&
		shellPath !== undefined &&
		getTerminalShell(shellPath) === 'posix' &&
		args.some((arg) => arg.startsWith('"/'));

	return isRewritten ? `MSYS_NO_PATHCONV=1 ${commandLine}` : commandLine;
}

/**
 * Quotes `arg` as one word of a cmd.exe command line that is then split into
 * argv by the C runtime of the started program.
 *
 * - Backslashes before a quote (the closing one or an escaped inner one) are
 *   doubled, or the C runtime would read `\"` as a literal quote and merge
 *   the following arguments into this one.
 * - cmd.exe expands `%VAR%` even inside quotes, so each `%` is written
 *   outside the quotes as `^%`: the caret makes the variable name invalid
 *   during expansion and is removed afterwards, leaving a plain `%`.
 */
export function quoteForCmd(arg: string): string {
	if (/^[\w\-.:\\/=@+,]+$/.test(arg)) {
		return arg;
	}

	const quoteSegment = (segment: string) =>
		`"${segment.replace(/(\\*)"/g, '$1$1""').replace(/(\\+)$/, '$1$1')}"`;
	return arg.split('%').map(quoteSegment).join('^%');
}
