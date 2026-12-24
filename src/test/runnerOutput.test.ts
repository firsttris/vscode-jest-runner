import {
	detectPrintedReports,
	RunnerOutputStream,
} from '../reporting/runnerOutput';
import { buildMarker } from '../reporting/structuredOutput';

const NONE = { json: false, junit: false };
const JSON_REPORT = '{"numFailedTestSuites":0,"testResults":[{"a":"b\\n"}]}\n';
const JUNIT_REPORT =
	'<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="x">\n<testsuite/>\n</testsuites>\n';

/** Pushes `output` in chunks of `size` and returns the text and payloads. */
const run = (output: string, size: number, reports = NONE) => {
	const stream = new RunnerOutputStream('s1', reports);
	const payloads: unknown[] = [];
	let text = '';
	for (let i = 0; i < output.length; i += size) {
		const result = stream.push(output.slice(i, i + size));
		payloads.push(...result.messages.map((m) => m.payload));
		text += result.text;
	}
	return { text: text + stream.flush(), payloads };
};

describe('RunnerOutputStream', () => {
	describe.each([1, 2, 7, 10_000])('in chunks of %d characters', (size) => {
		it('removes structured messages and returns their payloads', () => {
			const output = `before\n${buildMarker('s1', 'results', { a: 1 })}after @@JTR\n`;
			expect(run(output, size)).toEqual({
				text: 'before\r\nafter @@JTR\r\n',
				payloads: [{ a: 1 }],
			});
		});

		it('keeps the messages of another session as text', () => {
			const output = buildMarker('other', 'results', { a: 1 });
			expect(run(output, size)).toEqual({ text: output, payloads: [] });
		});

		it('removes the JSON report, also after text without a line end', () => {
			const output = `raw${JSON_REPORT}{"mine":1}\n`;
			expect(run(output, size, { json: true, junit: false }).text).toBe(
				'raw{"mine":1}\r\n',
			);
		});

		it('removes the JUnit report but not other XML', () => {
			const output = `<?xml version="1.0"?>\n<note/>\n${JUNIT_REPORT}done\n`;
			expect(run(output, size, { json: false, junit: true }).text).toBe(
				'<?xml version="1.0"?>\r\n<note/>\r\ndone\r\n',
			);
		});

		it('turns each line end into one CRLF', () => {
			expect(run('a\r\nb\nc\rd\r', size).text).toBe('a\r\nb\r\nc\rd\r');
		});
	});

	it('shows ordinary text at once', () => {
		const stream = new RunnerOutputStream('s1', { json: true, junit: true });
		expect(stream.push('waiting...').text).toBe('waiting...');
	});

	it('keeps a JSON line when no JSON report was asked for', () => {
		expect(run(JSON_REPORT, 5).text).toBe(JSON_REPORT.replace(/\n/, '\r\n'));
	});

	it('drops a message or report the process did not finish', () => {
		const frame = buildMarker('s1', 'results', { a: 1 }).slice(0, -20);
		expect(run(`x${frame}`, 5).text).toBe('x');
		expect(
			run(`x${JUNIT_REPORT.slice(0, 60)}`, 5, { json: false, junit: true })
				.text,
		).toBe('x');
	});

	it('knows from the arguments which reports are printed', () => {
		expect(detectPrintedReports(['a.js', '--json'])).toEqual({
			json: true,
			junit: false,
		});
		expect(detectPrintedReports(['run', '--reporter=json'])).toEqual({
			json: true,
			junit: false,
		});
		expect(detectPrintedReports(['--reporter=junit'])).toEqual({
			json: false,
			junit: true,
		});
	});
});
