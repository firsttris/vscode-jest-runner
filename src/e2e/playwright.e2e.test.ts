import { TestController } from '../test/__mocks__/vscode';
import { describeFramework } from './frameworks';
import { discover, runTests, withLogs } from './support';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

describeFramework({
	framework: 'playwright',
	files: {
		'passing.spec.ts': `import { test } from '@playwright/test';
test('first', () => {});
test('second', () => {});
`,
		'package.json': JSON.stringify({ name: 'playwright-project' }),
		'playwright.config.ts':
			"export default { testDir: '.', reporter: 'list' };\n",
		// No `page` fixture, so no browser has to be installed.
		'math.spec.ts': `import { expect, test } from '@playwright/test';
test('stands alone', () => {});
test.describe('math', () => {
	test('adds numbers', () => {
		expect(1 + 1).toBe(2);
	});
	test('fails', () => {
		expect(1).toBe(2);
	});
});
`,
	},
	testFile: 'math.spec.ts',
	wholeFileGap: 'batched runs have no per-test results to parse',
	onePassed: /\b1 passed\b/,
});

it('reports a whole file that passes', async () => {
	const controller = new TestController('e2e', 'e2e');
	const outcome = await runTests(controller, [
		discover(controller, 'playwright-project/passing.spec.ts'),
	]);

	withLogs(() => {
		expect(outcome).toMatchObject({
			passed: ['first', 'second'],
			failed: [],
			skipped: [],
			errored: [],
		});
	});
});
