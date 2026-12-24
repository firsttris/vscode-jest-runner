import {
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizePath } from '../utils/PathUtils';

import jestReporterSource from './jestReporterTemplate.js?raw';
import nodeReporterSource from './nodeReporterTemplate.js?raw';
import playwrightReporterSource from './playwrightReporterTemplate.js?raw';
import vitestReporterSource from './vitestReporterTemplate.js?raw';

interface ReporterPaths {
	jest: string;
	vitest: string;
	node: string;
	playwright: string;
}

let cachedPaths: ReporterPaths | undefined;

function hasContent(path: string, content: string): boolean {
	try {
		return readFileSync(path, 'utf8') === content;
	} catch {
		return false;
	}
}

/**
 * All VS Code windows share these files. Writing one in place empties it for a
 * moment, and a runner another window starts right then finds no reporter. So
 * an up-to-date file is left alone and an outdated one replaced in one step.
 */
function writeReporterFile(path: string, content: string): void {
	if (hasContent(path, content)) return;

	const temporaryPath = `${path}.${process.pid}.tmp`;
	writeFileSync(temporaryPath, content, 'utf8');
	try {
		renameSync(temporaryPath, path);
	} catch (error) {
		rmSync(temporaryPath, { force: true });
		// Windows refuses while the file is open, maybe by a window that has
		// just written the same content.
		if (!hasContent(path, content)) throw error;
	}
}

export function getReporterPaths(): ReporterPaths {
	if (cachedPaths) return cachedPaths;

	const dir = join(tmpdir(), 'vscode-jest-runner-reporters');
	mkdirSync(dir, { recursive: true });

	const jestPath = join(dir, 'jest-reporter.cjs');
	const vitestPath = join(dir, 'vitest-reporter.cjs');
	const nodePath = join(dir, 'node-reporter.mjs');
	const playwrightPath = join(dir, 'playwright-reporter.cjs');

	writeReporterFile(jestPath, jestReporterSource);
	writeReporterFile(vitestPath, vitestReporterSource);
	writeReporterFile(nodePath, nodeReporterSource);
	writeReporterFile(playwrightPath, playwrightReporterSource);

	cachedPaths = {
		jest: normalizePath(jestPath),
		vitest: normalizePath(vitestPath),
		node: normalizePath(nodePath),
		playwright: normalizePath(playwrightPath),
	};
	return cachedPaths;
}
