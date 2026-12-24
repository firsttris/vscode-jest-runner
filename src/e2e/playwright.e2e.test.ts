import { TestController } from '../test/__mocks__/vscode';
import { describeFramework } from './frameworks';
import { discover, readIfExists, root, runTests, withLogs } from './support';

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
		'browsers/playwright.config.ts': `export default {
	testDir: '.',
	// Prints nothing itself, like the default of new Playwright projects.
	reporter: [['json', { outputFile: 'report.json' }]],
	projects: [{ name: 'one' }, { name: 'two' }],
};
`,
		'browsers/names.spec.ts': `import { expect, test } from '@playwright/test';
test.describe('a', () => { test('works', () => {}); });
test.describe('b', () => {
	test('works', () => {
		expect('two').not.toBe(test.info().project.name);
	});
	test.skip('skipped', () => {});
	const n = [2].pop();
	test(\`number \${n}\`, () => { expect(n).toBe(1); });
});
`,
		'browsers/broken.spec.ts': `import { test } from '@playwright/test';
import './missing';
test('never runs', () => {});
`,
		'setup/playwright.config.ts':
			"export default { testDir: '.', globalSetup: './setup.ts' };\n",
		'setup/setup.ts':
			"export default () => { throw new Error('no database'); };\n",
		'setup/some.spec.ts': `import { test } from '@playwright/test';
test('needs the setup', () => {});
`,
	},
	testFile: 'math.spec.ts',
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

describe('Test Explorer runs of playwright', () => {
	const run = (file: string) => {
		const controller = new TestController('e2e', 'e2e');
		return runTests(controller, [
			discover(controller, `playwright-project/${file}`),
		]);
	};

	it('fails a test that failed in one of several projects and says why and where', async () => {
		const outcome = await run('browsers/names.spec.ts');

		withLogs(() => {
			expect(outcome).toMatchObject({
				passed: ['works'],
				failed: ['number ${n}', 'works'],
				skipped: ['skipped'],
				errored: [],
			});
			const { message, location } = outcome.failures.works;
			expect(message).toContain('[two]');
			expect(message).not.toContain('[one]');
			expect(message).toContain('Expected: not "two"');
			expect(location.range.line ?? location.range.start.line).toBe(4);
			// Playwright's own output is shown, our message is not.
			expect(outcome.output).toMatch(/\d passed/);
			expect(outcome.output).not.toContain('@@JTR');
		});
		// The user's reporter still runs.
		expect(
			readIfExists(`${root}/playwright-project/browsers/report.json`),
		).toContain('"suites"');
	});

	it.each([
		[
			'the file did not load',
			'browsers/broken.spec.ts',
			'never runs',
			'missing',
		],
		[
			'the setup failed',
			'setup/some.spec.ts',
			'needs the setup',
			'no database',
		],
	])('fails the tests if %s', async (_, file, test, reason) => {
		const outcome = await run(file);

		withLogs(() => {
			expect(outcome.failed).toEqual([test]);
			expect(outcome.messages[0]).toContain(reason);
		});
	});
});
