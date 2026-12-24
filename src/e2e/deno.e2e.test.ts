import { describeFramework } from './frameworks';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

describeFramework({
	framework: 'deno',
	files: {
		'deno.json': '{}',
		// Nothing from jsr.io, so that the test needs no network.
		'math.test.ts': `Deno.test('stands alone', () => {});
Deno.test('adds numbers', () => {
	if (1 + 1 !== 2) throw new Error('expected 2');
});
Deno.test('fails', () => {
	throw new Error('expected 2');
});
`,
	},
	testFile: 'math.test.ts',
	testNamePattern: 'adds numbers',
	runtime: 'deno',
	onePassed: /ok \| 1 passed \| 0 failed/,
});
