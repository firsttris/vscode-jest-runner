import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { normalizePath } from '../utils/PathUtils';
import {
	packageRunner,
	resolveBinaryPath,
	resolveConfigPath,
} from '../utils/ResolverUtils';

describe('resolveConfigPath', () => {
	let tmpDir: string;
	let parentDir: string;
	let workspaceDir: string;

	beforeEach(() => {
		// Create tmp structure
		// /tmp/test-runner/parent/jest.config.js
		// /tmp/test-runner/parent/workspace/
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-test-'));
		parentDir = path.join(tmpDir, 'parent');
		workspaceDir = path.join(parentDir, 'workspace');

		fs.mkdirSync(parentDir);
		fs.mkdirSync(workspaceDir);
	});

	afterEach(() => {
		try {
			fs.rmSync(tmpDir, { recursive: true, force: true });
		} catch {
			// ignore
		}
	});

	it('should find config in the current directory', () => {
		fs.writeFileSync(
			path.join(workspaceDir, 'jest.config.js'),
			'module.exports = {};',
		);
		const result = resolveConfigPath(['jest.config.js'], workspaceDir);
		expect(result).toBeDefined();
		expect(result!.toLowerCase()).toContain('jest.config.js');
	});

	it('should find config in parent directory if no stopPath is provided', () => {
		fs.writeFileSync(
			path.join(parentDir, 'jest.config.js'),
			'module.exports = {};',
		);
		const result = resolveConfigPath(['jest.config.js'], workspaceDir);
		expect(result).toBeDefined();
		// resolveConfigPath likely returns normalized paths (forward slashes) on all platforms if implemented that way
		const expected = normalizePath(path.join(parentDir, 'jest.config.js'));
		expect(result!.toLowerCase()).toContain(expected.toLowerCase());
	});

	it('should NOT find config in parent directory if stopPath is set to workspace', () => {
		fs.writeFileSync(
			path.join(parentDir, 'jest.config.js'),
			'module.exports = {};',
		);

		const result = resolveConfigPath(
			['jest.config.js'],
			workspaceDir,
			workspaceDir, // Stop at workspace
		);

		expect(result).toBeUndefined();
	});

	it('should find config in workspace directory even if stopPath is set to workspace', () => {
		fs.writeFileSync(
			path.join(workspaceDir, 'jest.config.js'),
			'module.exports = {};',
		);

		const result = resolveConfigPath(
			['jest.config.js'],
			workspaceDir,
			workspaceDir,
		);

		expect(result).toBeDefined();

		const expected = normalizePath(path.join(workspaceDir, 'jest.config.js'));
		expect(result!.toLowerCase()).toBe(expected.toLowerCase());
	});
});

describe('resolveBinaryPath and packageRunner (#544)', () => {
	let root: string;
	let pkgDir: string;

	beforeEach(() => {
		// root/node_modules/vitest (installed at the root of a monorepo), root/packages/app
		// The real path: on macOS the temp folder is a symlink (/var → /private/var), and Node
		// resolves packages to their real path
		root = fs.realpathSync(
			fs.mkdtempSync(path.join(os.tmpdir(), 'jest-runner-bin-')),
		);
		pkgDir = path.join(root, 'packages', 'app');
		fs.mkdirSync(pkgDir, { recursive: true });
	});

	afterEach(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	const install = (dir: string) => {
		const vitestDir = path.join(dir, 'node_modules', 'vitest');
		fs.mkdirSync(vitestDir, { recursive: true });
		fs.writeFileSync(
			path.join(vitestDir, 'package.json'),
			JSON.stringify({ name: 'vitest', bin: { vitest: './vitest.mjs' } }),
		);
		fs.writeFileSync(path.join(vitestDir, 'vitest.mjs'), '');
		return vitestDir;
	};

	it('finds the binary in node_modules above the working directory', () => {
		const vitestDir = install(root);
		expect(resolveBinaryPath('vitest', pkgDir)?.toLowerCase()).toBe(
			normalizePath(path.join(vitestDir, 'vitest.mjs')).toLowerCase(),
		);
	});

	it('finds a package whose exports keep require from resolving its package.json', () => {
		const vitestDir = install(root);
		// Node's require.resolve refuses "vitest/package.json" when the exports map leaves it out
		fs.writeFileSync(
			path.join(vitestDir, 'package.json'),
			JSON.stringify({
				name: 'vitest',
				bin: { vitest: './vitest.mjs' },
				exports: { '.': { import: './index.js' } },
			}),
		);
		expect(resolveBinaryPath('vitest', pkgDir)?.toLowerCase()).toBe(
			normalizePath(path.join(vitestDir, 'vitest.mjs')).toLowerCase(),
		);
	});

	it('runs an unresolved binary with the package manager of the lockfile', () => {
		expect(packageRunner(pkgDir)).toBe('npx --no-install');
		fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), '');
		expect(packageRunner(pkgDir)).toBe('pnpm exec');
		fs.rmSync(path.join(root, 'pnpm-lock.yaml'));
		fs.writeFileSync(path.join(root, 'yarn.lock'), '');
		expect(packageRunner(pkgDir)).toBe('yarn');
	});
});
