import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

/** What a VS Code window does on its first run: a fresh module, no cache. */
const loadInNewWindow = () => {
	let paths: { jest: string } | undefined;
	jest.isolateModules(() => {
		paths = require('../reporters/reporterPaths').getReporterPaths();
	});
	return paths!;
};

describe('getReporterPaths', () => {
	let tmp: string;

	beforeEach(() => {
		tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-reporters-'));
		jest.spyOn(os, 'tmpdir').mockReturnValue(tmp);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		fs.rmSync(tmp, { recursive: true, force: true });
	});

	it('leaves files another window may be using untouched', () => {
		const { jest: file } = loadInNewWindow();
		expect(path.resolve(file).startsWith(path.resolve(tmp))).toBe(true);
		const longAgo = new Date(1000);
		fs.utimesSync(file, longAgo, longAgo);

		loadInNewWindow();

		expect(fs.statSync(file).mtimeMs).toBe(longAgo.getTime());
	});

	it('replaces an outdated file without ever showing it half written', () => {
		const { jest: file } = loadInNewWindow();
		const current = fs.readFileSync(file, 'utf8');
		fs.writeFileSync(file, 'outdated');
		const outdated = fs.statSync(file).ino;

		loadInNewWindow();

		expect(fs.readFileSync(file, 'utf8')).toBe(current);
		// Another file moved into place, not the old one truncated and refilled.
		expect(fs.statSync(file).ino).not.toBe(outdated);
		const names = fs.readdirSync(path.dirname(file));
		expect(names.filter((name) => name.endsWith('.tmp'))).toEqual([]);
	});
});
