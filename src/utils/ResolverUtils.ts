import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { logDebug, logWarning } from './Logger';
import { normalizePath } from './PathUtils';

/** The binary `lookupName` of the package whose package.json is at `pkgJsonPath`, if it exists */
function binFromPackageJson(
	pkgJsonPath: string,
	lookupName: string,
): string | undefined {
	const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf-8'));
	const binEntry =
		typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.[lookupName];
	if (!binEntry) return undefined;
	const binPath = join(dirname(pkgJsonPath), binEntry);
	return existsSync(binPath) ? normalizePath(binPath) : undefined;
}

/** `node_modules/<packageName>/package.json` in `cwd` or a folder above it */
function findInstalledPackage(
	packageName: string,
	cwd: string,
): string | undefined {
	let dir = cwd;
	for (let depth = 0; depth < 50; depth++) {
		const candidate = join(dir, 'node_modules', packageName, 'package.json');
		if (existsSync(candidate)) return candidate;
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return undefined;
}

export function resolveBinaryPath(
	packageName: string,
	cwd: string,
	binName?: string,
): string | undefined {
	const lookupName = binName || packageName;
	try {
		const requireFromCwd = createRequire(join(cwd, 'package.json'));
		const pkgJsonPath = requireFromCwd.resolve(`${packageName}/package.json`);
		const binPath = binFromPackageJson(pkgJsonPath, lookupName);
		if (binPath) {
			logDebug(
				`Resolved binary via package.json for ${lookupName}: ${binPath}`,
			);
			return binPath;
		}
	} catch (error) {
		// Node's resolution can fail where the package is installed all the same (pnpm's
		// symlinked layout, #544): look for its folder before falling back to a package runner
		logDebug(`Could not resolve ${packageName} from ${cwd}: ${error}`);
	}
	try {
		const pkgJsonPath = findInstalledPackage(packageName, cwd);
		const binPath = pkgJsonPath && binFromPackageJson(pkgJsonPath, lookupName);
		if (binPath) {
			logDebug(
				`Resolved binary via node_modules for ${lookupName}: ${binPath}`,
			);
			return binPath;
		}
	} catch (error) {
		logWarning(`Failed to resolve binary path for ${packageName}: ${error}`);
	}
	logDebug(`No installed ${packageName} found from ${cwd}`);
	return undefined;
}

/**
 * The command that runs an installed package's binary when it cannot be resolved, after the
 * lockfile in `cwd` or above: pnpm and Yarn projects may have no npm, so no npx (#544)
 */
export function packageRunner(cwd: string): string {
	const runners: Array<[string, string]> = [
		['pnpm-lock.yaml', 'pnpm exec'],
		['yarn.lock', 'yarn'],
		['package-lock.json', 'npx --no-install'],
	];
	let dir = cwd;
	for (let depth = 0; depth < 50; depth++) {
		const found = runners.find(([lockfile]) => existsSync(join(dir, lockfile)));
		if (found) return found[1];
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return 'npx --no-install';
}

export function resolveConfigPath(
	configNames: string[],
	cwd: string,
	stopPath?: string,
	validator?: (path: string) => boolean,
): string | undefined {
	let currentDir = normalizePath(cwd);
	const stopDir = stopPath ? normalizePath(stopPath) : undefined;

	const MAX_DEPTH = 50;
	let depth = 0;

	while (depth < MAX_DEPTH) {
		for (const configName of configNames) {
			const configPath = join(currentDir, configName);
			if (existsSync(configPath)) {
				if (validator && !validator(configPath)) {
					continue;
				}
				logDebug(`Found config ${configName} at: ${configPath}`);
				return normalizePath(configPath);
			}
		}

		if (stopDir && currentDir === stopDir) {
			break;
		}

		const parentDir = dirname(currentDir);
		if (parentDir === currentDir) {
			break;
		}
		currentDir = parentDir;
		depth++;
	}

	return undefined;
}
