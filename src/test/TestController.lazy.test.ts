import * as vscode from 'vscode';
import * as parser from '../parser';
import { TestRunExecutor } from '../testController/TestRunExecutor';
import {
	CancellationToken,
	setupTestController,
	type TestControllerSetup,
	type TestItem,
} from './testControllerSetup';

jest.mock('child_process');

const FILE_1 = '/workspace/test1.test.ts';
const FILE_2 = '/workspace/test2.spec.ts';

describe('JestTestController - files parsed on demand', () => {
	let setup: TestControllerSetup;
	let controller: any;
	let run: jest.SpyInstance;

	const parsedFiles = () =>
		(parser.parseTestFile as jest.Mock).mock.calls.map(([file]) => file);
	const file = (path: string): TestItem => controller.items.get(path);
	const profile = (label: string) =>
		controller.createRunProfile.mock.calls.find(
			([name]: [string]) => name === label,
		)[2];

	beforeEach(async () => {
		jest.clearAllMocks();
		setup = setupTestController();
		controller = (vscode.tests.createTestController as jest.Mock).mock
			.results[0].value;
		run = jest.spyOn(TestRunExecutor.prototype, 'runHandler');
		run.mockResolvedValue(undefined);
		await controller.resolveHandler();
	});

	afterEach(() => {
		(vscode.workspace as any).textDocuments = [];
		setup.controller?.dispose();
		jest.restoreAllMocks();
	});

	it('lists the files as expandable without parsing them', () => {
		expect(parsedFiles()).toEqual([]);
		expect(file(FILE_1).canResolveChildren).toBe(true);
		expect(file(FILE_1).children.size).toBe(0);
	});

	it('parses a file when it is expanded', async () => {
		await controller.resolveHandler(file(FILE_1));

		expect(parsedFiles()).toEqual([FILE_1]);
		expect(file(FILE_1).canResolveChildren).toBe(false);
		expect(file(FILE_1).children.size).toBe(1);
	});

	it('parses the files of a run before it starts', async () => {
		run.mockImplementation(async () => {
			expect(file(FILE_1).children.size).toBe(1);
		});

		await profile('Run')({ include: [file(FILE_1)] }, new CancellationToken());

		expect(run).toHaveBeenCalledTimes(1);
		expect(parsedFiles()).toEqual([FILE_1]);
	});

	it('parses all files but the excluded ones to run everything', async () => {
		await profile('Run')(
			{ include: undefined, exclude: [file(FILE_2)] },
			new CancellationToken(),
		);

		expect(parsedFiles()).toEqual([FILE_1]);
	});

	it('parses open files again after a rediscovery', async () => {
		(vscode.workspace as any).textDocuments = [
			{ uri: vscode.Uri.file(FILE_2) },
		];
		await (setup.controller as any).refreshAllTests();

		expect(parsedFiles()).toEqual([FILE_2]);
		expect(file(FILE_2).children.size).toBe(1);
	});
});
