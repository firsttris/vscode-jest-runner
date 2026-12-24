import { describeFramework, testFile } from './frameworks';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

describeFramework({
	framework: 'bun',
	files: {
		'package.json': JSON.stringify({ name: 'bun-project' }),
		'math.test.ts': testFile(
			"import { describe, expect, it } from 'bun:test';",
		),
	},
	testFile: 'math.test.ts',
	runtime: 'bun',
	onePassed: /\b1 pass\b[\s\S]*\b0 fail\b/,
});
