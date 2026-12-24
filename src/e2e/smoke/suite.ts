/** Runs in the extension host of the VS Code that `runSmoke.ts` starts. */
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as vscode from 'vscode';

const EXTENSION_ID = 'firsttris.vscode-jest-runner';

async function waitFor<T>(
	what: string,
	attempt: () => T | undefined | PromiseLike<T | undefined>,
	timeout = 60_000,
): Promise<T> {
	const start = Date.now();
	for (;;) {
		const value = await attempt();
		if (value) return value;
		if (Date.now() - start > timeout) {
			throw new Error(`Timed out waiting for ${what}`);
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

function getExtension(): vscode.Extension<unknown> {
	const extension = vscode.extensions.getExtension(EXTENSION_ID);
	assert.ok(extension, `${EXTENSION_ID} is not installed`);
	return extension;
}

const checks: Record<string, () => Promise<void>> = {
	'activates on its own after startup': async () => {
		await waitFor('the activation', () => getExtension().isActive);
	},

	'registers every command of package.json': async () => {
		const contributed: { command: string }[] =
			getExtension().packageJSON.contributes.commands;
		const registered = new Set(await vscode.commands.getCommands(true));
		assert.ok(contributed.length > 0);
		assert.deepEqual(
			contributed.map((c) => c.command).filter((c) => !registered.has(c)),
			[],
		);
	},

	'shows Run and Debug above each block of a test file': async () => {
		const [uri] = await vscode.workspace.findFiles('sample.test.js');
		assert.ok(uri, 'sample.test.js is not in the workspace');
		await vscode.window.showTextDocument(uri);

		const lenses = await waitFor('the CodeLenses', async () => {
			const found = await vscode.commands.executeCommand<vscode.CodeLens[]>(
				'vscode.executeCodeLensProvider',
				uri,
				100,
			);
			return found?.length ? found : undefined;
		});
		const titles = lenses
			.map((l) => `${l.range.start.line + 1}: ${l.command?.title}`)
			.sort();
		assert.deepEqual(titles, ['1: Debug', '1: Run', '2: Debug', '2: Run']);
	},

	'runs tests through the Test Explorer once it is enabled': async () => {
		const marker = process.env.SMOKE_MARKER;
		assert.ok(marker, 'SMOKE_MARKER is not set');
		assert.ok(!fs.existsSync(marker), 'the test ran before it was asked to');

		await vscode.workspace
			.getConfiguration('jestrunner')
			.update('enableTestExplorer', true, vscode.ConfigurationTarget.Global);

		// The API cannot list test controllers, so the proof is a run: without
		// the controller there is nothing for this command to start.
		await waitFor('a run from the Test Explorer', async () => {
			await vscode.commands.executeCommand('testing.runAll');
			return fs.existsSync(marker);
		});
	},
};

export async function run(): Promise<void> {
	const failed: string[] = [];
	for (const [name, check] of Object.entries(checks)) {
		try {
			await check();
			console.log(`✓ ${name}`);
		} catch (error) {
			failed.push(name);
			console.error(`✗ ${name}\n`, error);
		}
	}
	if (failed.length > 0) {
		throw new Error(`${failed.length} smoke check(s) failed`);
	}
}
