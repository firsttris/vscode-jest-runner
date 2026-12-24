/**
 * Starts a real VS Code with the built extension and a small Jest project,
 * and runs `suite.ts` in its extension host. Everything else in the tests
 * uses a mock of the VS Code API; this is the check against the real one.
 *
 * Run with `npm run test:smoke` (needs a display; CI uses xvfb-run).
 * `VSCODE_VERSION` picks another version than the latest stable one.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runTests } from '@vscode/test-electron';

/** `out/smoke`, where this file is compiled to, is two levels below. */
const REPO_ROOT = path.resolve(__dirname, '../..');

async function main(): Promise<void> {
	const temp = fs.realpathSync.native(
		fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-smoke-')),
	);
	const workspace = path.join(temp, 'workspace');
	const nodeModules = path.join(workspace, 'node_modules');
	const marker = path.join(temp, 'test-ran');

	try {
		fs.mkdirSync(workspace);
		fs.symlinkSync(
			path.join(REPO_ROOT, 'node_modules'),
			nodeModules,
			'junction',
		);
		fs.writeFileSync(
			path.join(workspace, 'package.json'),
			JSON.stringify({ name: 'smoke', devDependencies: { jest: '*' } }),
		);
		fs.writeFileSync(
			path.join(workspace, 'jest.config.js'),
			'module.exports = {};\n',
		);
		// The marker shows the suite that a Test Explorer run reached Jest.
		fs.writeFileSync(
			path.join(workspace, 'sample.test.js'),
			`describe('sample', () => {
	it('runs', () => {
		require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ran');
	});
});
`,
		);

		await runTests({
			version: process.env.VSCODE_VERSION || 'stable',
			extensionDevelopmentPath: REPO_ROOT,
			extensionTestsPath: path.join(__dirname, 'suite.js'),
			extensionTestsEnv: { SMOKE_MARKER: marker },
			launchArgs: [
				workspace,
				'--disable-extensions',
				// Short, as the path of its IPC socket is limited to ~100 characters.
				`--user-data-dir=${path.join(temp, 'user')}`,
			],
		});
	} finally {
		// The link first, never what it points to.
		fs.rmSync(nodeModules, { force: true });
		fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
	}
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
