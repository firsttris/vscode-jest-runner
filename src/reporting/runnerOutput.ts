import {
	extractStructuredMessages,
	START,
	type StructuredMessage,
} from './structuredOutput';

/** Machine-readable reports the runner was asked to print to its output. */
export interface PrintedReports {
	json: boolean;
	junit: boolean;
}

// First keys of the --json output of Jest and the json reporter of Vitest.
// Both print it as a single line with a line end.
const JSON_REPORT_STARTS = ['{"numFailedTestSuites"', '{"numTotalTestSuites"'];
const XML_START = '<?xml';
const JUNIT_END = '</testsuites>';

export function detectPrintedReports(args: string[]): PrintedReports {
	return {
		json: args.includes('--json') || args.includes('--reporter=json'),
		junit: args.includes('--reporter=junit'),
	};
}

/** Length of the longest end of `text` that `marker` may start with. */
const partialMarkerLength = (text: string, marker: string): number => {
	for (
		let length = Math.min(text.length, marker.length - 1);
		length > 0;
		length--
	) {
		if (text.endsWith(marker.slice(0, length))) return length;
	}
	return 0;
};

/**
 * Splits one output stream of a runner, chunk by chunk, into the structured
 * messages of our reporters and the text to show in the Test Results panel.
 * That text leaves out the messages and the reports printed for parsing, and
 * has the CRLF line ends the panel needs. Only text that may be the start of
 * such a block is held back until the next chunk.
 */
export class RunnerOutputStream<T = unknown> {
	private pendingFrame = '';
	private pendingReport = '';
	private pendingCarriageReturn = '';
	private skippingLine = false;
	private readonly reportStarts: string[];

	constructor(
		private readonly sessionId?: string,
		reports: PrintedReports = { json: false, junit: false },
	) {
		this.reportStarts = [
			...(reports.json ? JSON_REPORT_STARTS : []),
			...(reports.junit ? [XML_START] : []),
		];
	}

	public push(chunk: string): {
		messages: StructuredMessage<T>[];
		text: string;
	} {
		const buffer = this.pendingFrame + chunk;
		const { messages, remaining } = extractStructuredMessages<T>(
			buffer,
			this.sessionId,
		);

		let text = '';
		let position = 0;
		for (const message of messages) {
			text += buffer.slice(position, message.start);
			position = message.end;
		}

		const pendingLength = remaining.startsWith(START)
			? remaining.length
			: partialMarkerLength(remaining, START);
		const pendingStart = buffer.length - pendingLength;
		text += buffer.slice(position, pendingStart);
		this.pendingFrame = buffer.slice(pendingStart);

		return { messages, text: this.toCrlf(this.removeReports(text)) };
	}

	/** The text held back when the stream ends, unless it is a cut-off block. */
	public flush(): string {
		const frame = this.pendingFrame.startsWith(START) ? '' : this.pendingFrame;
		const report = this.removeReports(frame) + this.pendingReport;
		const text =
			this.toCrlf(isJUnitReport(report) ? '' : report) +
			this.pendingCarriageReturn;
		this.pendingFrame = '';
		this.pendingReport = '';
		this.pendingCarriageReturn = '';
		return text;
	}

	private removeReports(chunk: string): string {
		if (this.reportStarts.length === 0) return chunk;

		let rest = this.pendingReport + chunk;
		let text = '';
		this.pendingReport = '';

		while (rest) {
			if (this.skippingLine) {
				const lineEnd = rest.indexOf('\n');
				if (lineEnd === -1) return text;
				this.skippingLine = false;
				rest = rest.slice(lineEnd + 1);
				continue;
			}

			const start = this.findReportStart(rest);
			if (start === -1) {
				const pending = Math.max(
					...this.reportStarts.map((marker) =>
						partialMarkerLength(rest, marker),
					),
				);
				this.pendingReport = rest.slice(rest.length - pending);
				return text + rest.slice(0, rest.length - pending);
			}

			text += rest.slice(0, start);
			rest = rest.slice(start);
			if (!rest.startsWith(XML_START)) {
				this.skippingLine = true;
				continue;
			}

			if (isOtherXml(rest)) {
				// XML a test logged: show it.
				text += XML_START;
				rest = rest.slice(XML_START.length);
				continue;
			}
			const end = rest.indexOf(JUNIT_END);
			if (end === -1) {
				this.pendingReport = rest;
				return text;
			}
			rest = rest.slice(end + JUNIT_END.length);
			this.skippingLine = true;
		}

		return text;
	}

	private findReportStart(text: string): number {
		const positions = this.reportStarts
			.map((marker) => text.indexOf(marker))
			.filter((position) => position !== -1);
		return positions.length > 0 ? Math.min(...positions) : -1;
	}

	private toCrlf(chunk: string): string {
		const text = this.pendingCarriageReturn + chunk;
		// Its line feed may follow in the next chunk.
		this.pendingCarriageReturn = text.endsWith('\r') ? '\r' : '';
		return text
			.slice(0, text.length - this.pendingCarriageReturn.length)
			.replace(/\r?\n/g, '\r\n');
	}
}

const XML_PROLOG = /^<\?xml[^>]*\?>\s*/;

const isJUnitReport = (text: string): boolean =>
	XML_PROLOG.test(text) &&
	text.replace(XML_PROLOG, '').startsWith('<testsuites');

/** Whether `text` starts an XML document that cannot become a JUnit report. */
const isOtherXml = (text: string): boolean => {
	if (!XML_PROLOG.test(text)) {
		// The prolog is a single short line; anything longer is none.
		return text.includes('\n') || text.length > 200;
	}
	const root = text.replace(XML_PROLOG, '').slice(0, '<testsuites'.length);
	return !'<testsuites'.startsWith(root);
};
