import { describeFramework, testFile } from './frameworks';

jest.mock('vscode', () => {
	const mock = jest.requireActual('../test/__mocks__/vscode');
	// Discovery builds ranges from positions, as the real API does.
	return { ...mock, Range: mock.VscodeRange };
});

describeFramework({
	framework: 'node-test',
	files: {
		'package.json': JSON.stringify({ name: 'node-test-project' }),
		// node:test has no expect of its own.
		'math.test.mjs': testFile(`import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const expect = (actual) => ({ toBe: (expected) => assert.equal(actual, expected) });`),
	},
	testFile: 'math.test.mjs',
	onePassed: /pass 1\b[\s\S]*fail 0\b/,
});
