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

/** Both values as text for the diff editor, if that shows a difference. */
function toDiff(expected, actual, inspect) {
	const format = (value) =>
		inspect(value, {
			depth: 20,
			sorted: true,
			compact: false,
			customInspect: false,
			maxArrayLength: 1000,
			maxStringLength: null,
		});
	const strings = typeof expected === 'string' && typeof actual === 'string';
	const diff = strings
		? { expected, actual }
		: { expected: format(expected), actual: format(actual) };
	return isUsefulDiff(diff) ? diff : undefined;
}

// Values may lose what sets them apart on their way out of the test process.
function isUsefulDiff({ expected, actual }) {
	return (
		expected !== actual &&
		expected.length <= MAX_DIFF_LENGTH &&
		actual.length <= MAX_DIFF_LENGTH
	);
}

/** `expect.any()` and the like, also after a worker serialized them. */
function hasAsymmetricMatcher(value, depth = 0) {
	if (!value || typeof value !== 'object' || depth > 20) return false;
	if (value.$$typeof || typeof value.inverse === 'boolean') return true;
	return Object.values(value).some((v) => hasAsymmetricMatcher(v, depth + 1));
}

/** The compared values, when one matcher failed that reports them. */
function extractDiff(failureDetails) {
	if (failureDetails?.length !== 1) return undefined;
	const result = failureDetails[0]?.matcherResult;
	// A passing matcher failed the test because of `.not`.
	if (result?.pass !== false) return undefined;
	if (!('expected' in result) || !('actual' in result)) return undefined;
	try {
		if (hasAsymmetricMatcher(result.expected)) return undefined;
		return toDiff(result.expected, result.actual, require('node:util').inspect);
	} catch (_err) {
		return undefined;
	}
}

class JestStructuredReporter {
	onRunComplete(_contexts, results) {
		const mapped = {
			numFailedTestSuites: results.numFailedTestSuites || 0,
			numFailedTests: results.numFailedTests || 0,
			numPassedTestSuites: results.numPassedTestSuites || 0,
			numPassedTests: results.numPassedTests || 0,
			numPendingTestSuites: results.numPendingTestSuites || 0,
			numPendingTests: results.numPendingTests || 0,
			numTotalTestSuites: results.numTotalTestSuites || 0,
			numTotalTests: results.numTotalTests || 0,
			success: results.success ?? results.numFailedTests === 0,
			testResults: (results.testResults || []).map((fileResult) => ({
				assertionResults: (fileResult.testResults || []).map((assertion) => ({
					ancestorTitles: assertion.ancestorTitles || [],
					title: assertion.title,
					fullName:
						assertion.fullName ||
						[...(assertion.ancestorTitles || []), assertion.title].join(' '),
					status: assertion.status,
					duration: assertion.duration,
					failureMessages: assertion.failureMessages,
					diff: extractDiff(assertion.failureDetails),
					location:
						assertion.location ||
						(assertion.line
							? { line: assertion.line, column: assertion.column || 0 }
							: undefined),
				})),
				// Reporters get the file as testFilePath; name is the --json field.
				name: fileResult.testFilePath || fileResult.name,
				// A suite that fails to run (e.g. an import error) has no failing
				// tests, only a testExecError.
				status:
					fileResult.numFailingTests > 0 || fileResult.testExecError
						? 'failed'
						: 'passed',
				message: fileResult.failureMessage || '',
				startTime:
					fileResult.perfStats?.start || fileResult.perfStats?.startTime || 0,
				endTime:
					fileResult.perfStats?.end || fileResult.perfStats?.endTime || 0,
			})),
		};

		emit('results', mapped);
	}
}

module.exports = JestStructuredReporter;
