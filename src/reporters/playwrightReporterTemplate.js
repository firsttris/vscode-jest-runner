const START = '@@JTR_START::';
const END = '@@JTR_END::';
const sessionId = process.env.JSTR_SESSION_ID || 'unknown';

function emit(type, payload) {
	try {
		const json = JSON.stringify(payload);
		// String length (UTF-16 code units) — the parser slices decoded strings, not bytes.
		const len = json.length;
		const message =
			START +
			sessionId +
			'::' +
			type +
			'::' +
			len +
			'::' +
			json +
			END +
			sessionId +
			'::' +
			type;
		process.stdout.write(message);
	} catch (_err) {}
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: matches ANSI colors
const ANSI_COLORS = /\u001b\[[0-9;]*m/g;

const toMessage = (error) =>
	(error?.stack || error?.message || error?.value || 'Test failed').replace(
		ANSI_COLORS,
		'',
	);

// How the runs of one test in several projects (browsers) count together.
const PRECEDENCE = ['failed', 'passed', 'skipped'];

function toStatus(test) {
	switch (test.outcome()) {
		case 'unexpected':
			return 'failed';
		case 'skipped':
			return 'skipped';
		default:
			// 'expected', or 'flaky': passed on a retry.
			return 'passed';
	}
}

/** Adds one test in one project to the assertions of its file. */
function addTest(assertions, test) {
	// The titles of root, project and file come first.
	const [, project, , ...titles] = test.titlePath();
	const key = JSON.stringify(titles);
	const status = toStatus(test);
	const result = test.results[test.results.length - 1];

	let assertion = assertions.get(key);
	if (!assertion) {
		assertion = {
			ancestorTitles: titles.slice(0, -1),
			title: test.title,
			fullName: titles.join(' '),
			status,
			duration: 0,
			location: {
				line: test.location.line,
				column: test.location.column - 1,
			},
		};
		assertions.set(key, assertion);
	}
	assertion.duration += result?.duration || 0;
	if (PRECEDENCE.indexOf(status) < PRECEDENCE.indexOf(assertion.status)) {
		assertion.status = status;
	}
	if (status !== 'failed') return;

	const errors = result?.errors?.length ? result.errors : [undefined];
	const prefix = project ? `[${project}] ` : '';
	if (!assertion.failureMessages) {
		assertion.failureMessages = [];
		const location = errors[0]?.location;
		// Where it failed, unless that is in a helper of another file.
		if (location?.file === test.location.file) {
			assertion.location = {
				line: location.line,
				column: location.column - 1,
			};
		}
	}
	assertion.failureMessages.push(...errors.map((e) => prefix + toMessage(e)));
}

class PlaywrightStructuredReporter {
	constructor() {
		this.errors = [];
	}

	// Lets Playwright add its own output when no other reporter prints any.
	printsToStdio() {
		return false;
	}

	onBegin(...args) {
		// Before 1.32 with the config as the first argument, as after.
		this.suite = args[args.length - 1];
	}

	/** Errors outside of tests: in loading a file or in the global setup. */
	onError(error) {
		this.errors.push(error);
	}

	onEnd() {
		const files = new Map();
		for (const test of this.suite?.allTests() || []) {
			// Never started, because of one of the errors.
			if (this.errors.length > 0 && test.results.length === 0) continue;
			const file = test.location.file;
			if (!files.has(file)) files.set(file, new Map());
			addTest(files.get(file), test);
		}

		const testResults = Array.from(files, ([name, assertions]) => {
			const assertionResults = Array.from(assertions.values());
			const count = (status) =>
				assertionResults.filter((a) => a.status === status).length;
			return {
				assertionResults,
				name,
				status: count('failed') > 0 ? 'failed' : 'passed',
				message: '',
				startTime: 0,
				endTime: 0,
				numFailingTests: count('failed'),
				numPassingTests: count('passed'),
				numPendingTests: count('skipped'),
			};
		});
		if (this.errors.length > 0) {
			// Without a name, as it is the reason for all tests that did not run.
			testResults.push({
				assertionResults: [],
				name: '',
				status: 'failed',
				message: this.errors.map(toMessage).join('\n\n'),
				startTime: 0,
				endTime: 0,
				numFailingTests: 0,
				numPassingTests: 0,
				numPendingTests: 0,
			});
		}

		const sum = (key) => testResults.reduce((n, file) => n + file[key], 0);
		const failedFiles = testResults.filter((f) => f.status === 'failed').length;
		const numFailedTests = sum('numFailingTests');
		const numPassedTests = sum('numPassingTests');
		const numPendingTests = sum('numPendingTests');
		emit('results', {
			numFailedTestSuites: failedFiles,
			numFailedTests,
			numPassedTestSuites: testResults.length - failedFiles,
			numPassedTests,
			numPendingTestSuites: 0,
			numPendingTests,
			numTotalTestSuites: testResults.length,
			numTotalTests: numFailedTests + numPassedTests + numPendingTests,
			success: failedFiles === 0,
			testResults,
		});
	}
}

module.exports = PlaywrightStructuredReporter;
