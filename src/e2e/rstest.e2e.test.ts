import { describeFramework, testFile } from './frameworks';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

describeFramework({
	framework: 'rstest',
	files: {
		'package.json': JSON.stringify({ name: 'rstest-project' }),
		// Rstest picks another reporter when it detects a coding agent.
		'rstest.config.mjs': "export default { reporters: ['default'] };\n",
		'math.test.ts': testFile(
			"import { describe, expect, it } from '@rstest/core';",
		),
	},
	testFile: 'math.test.ts',
	onePassed: /Tests\s+1 passed/,
});
