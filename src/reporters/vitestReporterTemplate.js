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

// Longer values would flood the message and make the diff editor slow.
const MAX_DIFF_LENGTH = 100000;

/** The compared values of a single failure; Vitest has them as text. */
function extractDiff(errors) {
	if (errors?.length !== 1 || !errors[0]) return undefined;
	const { expected, actual, showDiff, operator, message } = errors[0];
	if (typeof expected !== 'string' || typeof actual !== 'string') {
		return undefined;
	}
	const isNegated =
		/^not/.test(operator || '') || /\bnot to\b/.test(message || '');
	if (showDiff === false || isNegated || expected === actual) return undefined;
	return expected.length <= MAX_DIFF_LENGTH && actual.length <= MAX_DIFF_LENGTH
		? { expected, actual }
		: undefined;
}

function collectTests(task, ancestors, out) {
	if (!task) return;
	const nextAncestors = task.name ? [...ancestors, task.name] : ancestors;
	if (task.type === 'test') {
		const res = task.result || {};
		const state = res.state || 'skipped';
		const status =
			state === 'pass' ? 'passed' : state === 'fail' ? 'failed' : 'skipped';
		out.push({
			ancestorTitles: ancestors,
			title: task.name,
			fullName: nextAncestors.join(' '),
			status,
			duration: res.duration,
			failureMessages: res.errors
				? res.errors.map((e) => e?.message || String(e))
				: undefined,
			diff: extractDiff(res.errors),
			location: task.location
				? { line: task.location.line, column: task.location.column || 0 }
				: undefined,
		});
		return;
	}

	if (task.tasks && Array.isArray(task.tasks)) {
		for (const child of task.tasks) {
			collectTests(child, nextAncestors, out);
		}
	}
}

class VitestStructuredReporter {
	// Vitest >=4 only calls onTestRunEnd, Vitest 3 calls both, <3 only onFinished.
	onTestRunEnd(testModules = []) {
		this.reportedOnTestRunEnd = true;
		this.report(testModules.map((testModule) => testModule.task));
	}

	onFinished(files = []) {
		if (this.reportedOnTestRunEnd) return;
		this.report(files);
	}

	report(files) {
		const testResults = files.map((file) => {
			const assertions = [];
			// Start below the file task so ancestorTitles hold only describe
			// names, like in Jest's and Vitest's JSON results.
			for (const task of file.tasks || []) {
				collectTests(task, [], assertions);
			}
			const failed = assertions.filter((a) => a.status === 'failed').length;
			const pending = assertions.filter((a) => a.status === 'skipped').length;
			const passed = assertions.filter((a) => a.status === 'passed').length;
			// A file that fails to collect (e.g. an import error) has no failing
			// tests, only a failed state and file-level errors.
			const fileErrors = (file.result?.errors || []).map(
				(e) => e?.message || String(e),
			);
			const fileFailed =
				failed > 0 || file.result?.state === 'fail' || fileErrors.length > 0;
			return {
				assertionResults: assertions,
				name: file.filepath || file.name || '',
				status: fileFailed ? 'failed' : 'passed',
				message: fileErrors.join('\n\n'),
				startTime: file.result?.startTime || 0,
				endTime: file.result?.endTime || 0,
				numFailingTests: failed,
				numPassingTests: passed,
				numPendingTests: pending,
			};
		});

		const flatAssertions = testResults.flatMap((tr) => tr.assertionResults);
		const payload = {
			numFailedTestSuites: testResults.filter((t) => t.status === 'failed')
				.length,
			numFailedTests: flatAssertions.filter((a) => a.status === 'failed')
				.length,
			numPassedTestSuites: testResults.filter((t) => t.status === 'passed')
				.length,
			numPassedTests: flatAssertions.filter((a) => a.status === 'passed')
				.length,
			numPendingTestSuites: testResults.filter(
				(t) => t.status !== 'passed' && t.status !== 'failed',
			).length,
			numPendingTests: flatAssertions.filter((a) => a.status === 'skipped')
				.length,
			numTotalTestSuites: testResults.length,
			numTotalTests: flatAssertions.length,
			success:
				testResults.every((t) => t.status !== 'failed') &&
				flatAssertions.every((a) => a.status === 'passed'),
			testResults,
		};

		emit('results', payload);
	}
}

module.exports = VitestStructuredReporter;
