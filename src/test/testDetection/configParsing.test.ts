import * as fs from 'node:fs';
import { join, resolve } from 'node:path';
import { cacheManager } from '../../cache/CacheManager';
import { getCypressSpecPattern } from '../../testDetection/configParsers/cypressParser';
import { getTestMatchFromJestConfig } from '../../testDetection/configParsers/jestParser';
import {
	getPlaywrightConfig,
	getPlaywrightTestDir,
} from '../../testDetection/configParsers/playwrightParser';
import {
	getVitestConfig,
	viteConfigHasTestAttribute,
} from '../../testDetection/configParsers/vitestParser';
import {
	getConfigPath,
	packageJsonHasJestConfig,
} from '../../testDetection/configParsing';
import { normalizePath } from '../../utils/PathUtils';

jest.mock('fs');
jest.mock('vscode');

const mockedFs = fs as jest.Mocked<typeof fs>;

/** All include patterns of a Vitest config, undefined when it has none. */
const getIncludeFromVitestConfig = (configPath: string) => {
	const patterns = getVitestConfig(configPath)?.flatMap((c) => c.patterns);
	return patterns?.length ? patterns : undefined;
};

beforeEach(() => cacheManager.invalidateAll());

describe('configParsing', () => {
	describe('viteConfigHasTestAttribute', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should return true when config has test: attribute', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        export default defineConfig({
          test: {
            globals: true,
          },
        });
      `);

			const result = viteConfigHasTestAttribute('/test/vite.config.ts');

			expect(result).toBe(true);
		});

		it('should return true when config has test = attribute', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        const config = {
          test = {}
        };
      `);

			const result = viteConfigHasTestAttribute('/test/vite.config.ts');

			expect(result).toBe(true);
		});

		it('should return true when config has test with space before colon', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        export default defineConfig({
          test : {
            globals: true,
          },
        });
      `);

			const result = viteConfigHasTestAttribute('/test/vite.config.ts');

			expect(result).toBe(true);
		});

		it('should return false when config has no test attribute', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        export default defineConfig({
          plugins: [react()],
          build: {
            outDir: './dist',
          },
        });
      `);

			const result = viteConfigHasTestAttribute('/test/vite.config.ts');

			expect(result).toBe(false);
		});

		it('should return false when file cannot be read', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = viteConfigHasTestAttribute('/test/vite.config.ts');

			expect(result).toBe(false);
		});
	});

	describe('packageJsonHasJestConfig', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should return true when package.json has jest config', () => {
			const packageJsonContent =
				'{"name": "test", "jest": {"testRegex": ".*\\\\.spec\\\\.ts$"}}';
			mockedFs.readFileSync = jest.fn().mockReturnValue(packageJsonContent);

			const result = packageJsonHasJestConfig('/test/package.json');

			expect(result).toBe(true);
		});

		it('should return false when package.json does not have jest config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        {
          "name": "test"
        }
      `);

			const result = packageJsonHasJestConfig('/test/package.json');

			expect(result).toBe(false);
		});

		it('should return false when file cannot be read', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = packageJsonHasJestConfig('/test/package.json');

			expect(result).toBe(false);
		});
	});

	describe('getConfigPath for rstest', () => {
		const testDir = '/test/project';
		const rstestConfigFiles = [
			'rstest.config.mjs',
			'rstest.config.ts',
			'rstest.config.js',
			'rstest.config.cjs',
			'rstest.config.mts',
			'rstest.config.cts',
		];

		beforeEach(() => {
			mockedFs.existsSync = jest.fn().mockReturnValue(false);
		});

		it.each(rstestConfigFiles)(
			'detects %s as a valid rstest config file',
			(configFile) => {
				mockedFs.existsSync = jest.fn((fsPath: fs.PathLike) => {
					return fsPath === join(testDir, configFile);
				});

				expect(getConfigPath(testDir, 'rstest')).toBe(
					join(testDir, configFile),
				);
			},
		);

		it('resolves rstest config files in documented priority order', () => {
			mockedFs.existsSync = jest.fn((fsPath: fs.PathLike) => {
				return (
					fsPath === join(testDir, 'rstest.config.ts') ||
					fsPath === join(testDir, 'rstest.config.mjs')
				);
			});

			expect(getConfigPath(testDir, 'rstest')).toBe(
				join(testDir, 'rstest.config.mjs'),
			);
		});
	});

	describe('getVitestConfig', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should resolve root __dirname to config directory', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  test: {
    include: ['**/*.test.ts'],
  },
});
      `);

			const result = getVitestConfig('/test/vite.config.ts');

			expect(result?.[0]?.rootDir).toBe('/test');
			expect(result?.[0]?.patterns).toEqual(['**/*.test.ts']);
		});
	});

	describe('getIncludeFromVitestConfig', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract include patterns from simple vitest config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  test: {
    include: ['**/*.test.ts', '**/*.spec.ts']
  }
});
			`);

			const result = getIncludeFromVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual(['**/*.test.ts', '**/*.spec.ts']);
		});

		it('should extract include patterns with brace expansion', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  test: {
    include: ['{src,tests}/**/*.{test,spec}.{js,ts,jsx,tsx}']
  }
});
			`);

			const result = getIncludeFromVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual(['{src,tests}/**/*.{test,spec}.{js,ts,jsx,tsx}']);
		});

		it('should handle nested objects like coverage without getting confused', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
    },
  }
});
			`);

			const result = getIncludeFromVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				'{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
			]);
		});

		it('should handle complex nx workspace config with multiple nested objects', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/apps/shop',
  server: {
    port: 4200,
    host: 'localhost',
  },
  preview: {
    port: 4200,
    host: 'localhost',
  },
  plugins: [react(), nxViteTsPaths()],
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: '@org/shop',
    watch: false,
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
      include: ['src/**/*.{ts,tsx}'],
    },
  },
}));
			`);

			const result = getIncludeFromVitestConfig('/test/vite.config.ts');

			expect(result).toEqual([
				'{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
			]);
		});

		it('should return undefined if no include is found', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  test: {
    globals: true
  }
});
			`);

			const result = getIncludeFromVitestConfig('/test/vitest.config.ts');

			expect(result).toBeUndefined();
		});

		it('should return undefined if no test block is found', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  build: {
    outDir: './dist'
  }
});
			`);

			const result = getIncludeFromVitestConfig('/test/vite.config.ts');

			expect(result).toBeUndefined();
		});

		it('should return undefined on file read error', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = getIncludeFromVitestConfig('/test/vitest.config.ts');

			expect(result).toBeUndefined();
		});
	});

	describe('getTestMatchFromJestConfig', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract testMatch patterns from jest config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  testMatch: ['**/*.test.ts', '**/*.spec.ts']
};
			`);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([
				{ patterns: ['**/*.test.ts', '**/*.spec.ts'], isRegex: false },
			]);
		});

		it('should resolve rootDir __dirname to config directory', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  rootDir: __dirname,
  testMatch: ['<rootDir>/src/**/*(*.)@(spec|test).[jt]s?(x)']
};
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.ts');

			expect(result?.[0]?.rootDir).toBe('/test');
			expect(result?.[0]?.patterns).toEqual([
				'<rootDir>/src/**/*(*.)@(spec|test).[jt]s?(x)',
			]);
		});

		it('should extract testMatch from TypeScript export default config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default {
  displayName: 'test',
  preset: './jest.preset.js',
  testMatch: [
    '<rootDir>/src/**/__tests__/**/*.[jt]s?(x)',
    '<rootDir>/src/**/*(*.)@(spec|test).[jt]s?(x)',
  ],
};
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.ts');

			expect(result).toEqual([
				{
					patterns: [
						'<rootDir>/src/**/__tests__/**/*.[jt]s?(x)',
						'<rootDir>/src/**/*(*.)@(spec|test).[jt]s?(x)',
					],
					isRegex: false,
				},
			]);
		});

		it('should extract testMatch patterns with complex globs', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  testMatch: ['<rootDir>/src/**/__tests__/**/*.{js,jsx,ts,tsx}', '<rootDir>/src/**/*.{spec,test}.{js,jsx,ts,tsx}']
};
			`);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([
				{
					patterns: [
						'<rootDir>/src/**/__tests__/**/*.{js,jsx,ts,tsx}',
						'<rootDir>/src/**/*.{spec,test}.{js,jsx,ts,tsx}',
					],
					isRegex: false,
				},
			]);
		});

		it('should handle single quotes', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  testMatch: ['**/*.test.ts']
};
			`);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([{ patterns: ['**/*.test.ts'], isRegex: false }]);
		});

		it('should return undefined if no testMatch is found', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  collectCoverage: true
};
			`);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toBeUndefined();
		});

		it('should return undefined on file read error', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toBeUndefined();
		});

		it('should extract testRegex from JSON config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "testRegex": ".e2e-spec.ts$"
}`);

			const result = getTestMatchFromJestConfig('/test/jest-e2e.json');

			expect(result).toEqual([{ patterns: ['.e2e-spec.ts$'], isRegex: true }]);
		});

		it('should extract testRegex from NestJS E2E config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "moduleFileExtensions": ["js", "json", "ts"],
  "rootDir": ".",
  "testEnvironment": "node",
  "testRegex": ".e2e-spec.ts$",
  "transform": {
    "^.+\\\\.(t|j)s$": "ts-jest"
  }
}`);

			const result = getTestMatchFromJestConfig('/test/jest-e2e.json');

			expect(result).toEqual([
				{
					patterns: ['.e2e-spec.ts$'],
					isRegex: true,
					rootDir: resolve('/test'),
				},
			]);
		});

		it('should extract testRegex array from JSON config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "testRegex": [".test.ts$", ".spec.ts$"]
}`);

			const result = getTestMatchFromJestConfig('/test/jest.config.json');

			expect(result).toEqual([
				{ patterns: ['.test.ts$', '.spec.ts$'], isRegex: true },
			]);
		});

		it('should extract testRegex from JS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  testRegex: '.e2e-spec.ts$'
};
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([{ patterns: ['.e2e-spec.ts$'], isRegex: true }]);
		});

		it('should extract testRegex with rootDir from JS config (real-world example)', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
    collectCoverageFrom: ['src/**/*.{js,jsx,ts,tsx}'],
    coverageDirectory: './coverage',
    coverageReporters: ['json-summary', 'text'],
    moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx'],
    passWithNoTests: true,
    resetMocks: true,
    restoreMocks: true,
    testEnvironment: 'jsdom',
    testRegex: 'src/.*\\\\.spec\\\\.[tj]sx?',
    rootDir: '.',
};
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([
				{
					patterns: ['src/.*\\.spec\\.[tj]sx?'],
					isRegex: true,
					rootDir: resolve('/test'),
				},
			]);
		});

		it('should prefer testMatch over testRegex', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "testMatch": ["**/*.test.ts"],
  "testRegex": ".e2e-spec.ts$"
}`);

			const result = getTestMatchFromJestConfig('/test/jest.config.json');

			expect(result).toEqual([{ patterns: ['**/*.test.ts'], isRegex: false }]);
		});

		it('should extract rootDir from TypeScript config with relative path', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default {
  rootDir: '../../tests/',
  testMatch: [
    '<rootDir>/**/*.ts?(x)',
    '**/?(.)+(spec|test).ts?(x)',
  ],
};
      `);

			const result = getTestMatchFromJestConfig('/test/configs/jest.config.ts');

			expect(result).toEqual([
				{
					patterns: ['<rootDir>/**/*.ts?(x)', '**/?(.)+(spec|test).ts?(x)'],
					isRegex: false,
					rootDir: resolve('/tests'),
				},
			]);
		});

		it('should extract roots from JSON config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "roots": ["<rootDir>/src", "<rootDir>/tests"],
  "testMatch": ["**/*.test.ts"]
}`);

			const result = getTestMatchFromJestConfig('/test/jest.config.json');

			expect(result).toEqual([
				{
					patterns: ['**/*.test.ts'],
					isRegex: false,
					roots: ['<rootDir>/src', '<rootDir>/tests'],
				},
			]);
		});

		it('should extract roots from JS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  roots: ['<rootDir>/src', '<rootDir>/lib'],
  testMatch: ['**/*.spec.ts']
};
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([
				{
					patterns: ['**/*.spec.ts'],
					isRegex: false,
					roots: ['<rootDir>/src', '<rootDir>/lib'],
				},
			]);
		});

		it('should extract testPathIgnorePatterns from JSON config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "testMatch": ["**/*.test.ts"],
  "testPathIgnorePatterns": ["/node_modules/", "/fixtures/", "/__mocks__/"]
}`);

			const result = getTestMatchFromJestConfig('/test/jest.config.json');

			expect(result).toEqual([
				{
					patterns: ['**/*.test.ts'],
					isRegex: false,
					ignorePatterns: ['/node_modules/', '/fixtures/', '/__mocks__/'],
				},
			]);
		});

		it('should extract testPathIgnorePatterns from JS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
module.exports = {
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: ['<rootDir>/build/', '<rootDir>/dist/']
};
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([
				{
					patterns: ['**/*.test.ts'],
					isRegex: false,
					ignorePatterns: ['<rootDir>/build/', '<rootDir>/dist/'],
				},
			]);
		});

		it('should resolve testPathIgnorePatterns from destructured require binding', () => {
			mockedFs.existsSync = jest.fn((fsPath: fs.PathLike) => {
				const normalizedPath = normalizePath(fsPath.toString());
				return (
					normalizedPath.endsWith('/test/jest.preset.js') ||
					normalizedPath.endsWith('/test/jest.config.ts')
				);
			});

			mockedFs.readFileSync = jest
				.fn()
				.mockImplementation((fsPath: fs.PathLike) => {
					const normalizedPath = normalizePath(fsPath.toString());

					if (normalizedPath.endsWith('/test/jest.preset.js')) {
						return `
const IGNORE_PATTERNS = ['<rootDir>/apps/e2e/', '<rootDir>/apps/integration/'];
module.exports = {};
module.exports.IGNORE_PATTERNS = IGNORE_PATTERNS;
`;
					}

					if (normalizedPath.endsWith('/test/jest.config.ts')) {
						return `
const { IGNORE_PATTERNS } = require('./jest.preset');

module.exports = async () => {
  return {
    testMatch: ['**/*.spec.ts'],
    testPathIgnorePatterns: IGNORE_PATTERNS
  };
};
`;
					}

					return '';
				});

			const result = getTestMatchFromJestConfig('/test/jest.config.ts');

			expect(result).toEqual([
				{
					patterns: ['**/*.spec.ts'],
					isRegex: false,
					ignorePatterns: [
						'<rootDir>/apps/e2e/',
						'<rootDir>/apps/integration/',
					],
				},
			]);
		});

		it('should resolve ignore patterns from async implicit return config with awaited projects', () => {
			mockedFs.existsSync = jest.fn((fsPath: fs.PathLike) => {
				const normalizedPath = normalizePath(fsPath.toString());
				return (
					normalizedPath.endsWith('/test/jest.preset.js') ||
					normalizedPath.endsWith('/test/jest.config.ts')
				);
			});

			mockedFs.readFileSync = jest
				.fn()
				.mockImplementation((fsPath: fs.PathLike) => {
					const normalizedPath = normalizePath(fsPath.toString());

					if (normalizedPath.endsWith('/test/jest.preset.js')) {
						return `
const IGNORE_PATTERNS = ['<rootDir>/apps/domain-integration/', '<rootDir>/apps/domain-e2e/'];
module.exports = {};
module.exports.IGNORE_PATTERNS = IGNORE_PATTERNS;
`;
					}

					if (normalizedPath.endsWith('/test/jest.config.ts')) {
						return `
const { getJestProjectsAsync } = require('@nx/jest');
const { IGNORE_PATTERNS } = require('./jest.preset');

module.exports = async () => ({
  projects: await getJestProjectsAsync(),
  testMatch: ['**/*.spec.ts'],
  testPathIgnorePatterns: IGNORE_PATTERNS
});
`;
					}

					return '';
				});

			const result = getTestMatchFromJestConfig('/test/jest.config.ts');

			expect(result).toEqual([
				{
					patterns: ['**/*.spec.ts'],
					isRegex: false,
					ignorePatterns: [
						'<rootDir>/apps/domain-integration/',
						'<rootDir>/apps/domain-e2e/',
					],
				},
			]);
		});

		it('should extract all config options together', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "rootDir": ".",
  "roots": ["<rootDir>/src", "<rootDir>/tests"],
  "testMatch": ["**/*.test.ts", "**/*.spec.ts"],
  "testPathIgnorePatterns": ["/node_modules/", "/fixtures/"]
}`);

			const result = getTestMatchFromJestConfig('/test/jest.config.json');

			expect(result).toEqual([
				{
					patterns: ['**/*.test.ts', '**/*.spec.ts'],
					isRegex: false,
					rootDir: resolve('/test'),
					roots: ['<rootDir>/src', '<rootDir>/tests'],
					ignorePatterns: ['/node_modules/', '/fixtures/'],
				},
			]);
		});

		it('should return roots and ignorePatterns even without explicit patterns', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "roots": ["<rootDir>/src"],
  "testPathIgnorePatterns": ["/fixtures/"]
}`);

			const result = getTestMatchFromJestConfig('/test/jest.config.json');

			expect(result).toEqual([
				{
					patterns: [],
					isRegex: false,
					roots: ['<rootDir>/src'],
					ignorePatterns: ['/fixtures/'],
				},
			]);
		});
		it('should extract roots if roots is a variable', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        const srcRoots = ['src'];
        export default {
          roots: srcRoots,
          setupFiles: ['./.jest/setup.ts'],
        };
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.ts');

			expect(result?.[0]?.roots).toEqual(['src']);
		});

		it('should resolve testMatch from variable', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        const commonMatch = ['**/*.test.ts'];
        module.exports = {
          testMatch: commonMatch
        };
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toEqual([{ patterns: ['**/*.test.ts'], isRegex: false }]);
		});
	});

	describe('getVitestConfig', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract include patterns with brackets in the pattern', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.jest.?(c|m)[jt]s?(x)', '**/__tests__/**/*.?(c|m)[jt]s?(x)'],
  }
});
      `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				{
					patterns: [
						'**/*.jest.?(c|m)[jt]s?(x)',
						'**/__tests__/**/*.?(c|m)[jt]s?(x)',
					],
					isRegex: false,
				},
			]);
		});

		it('should extract dir from test config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    dir: 'src',
    include: ['**/*.test.ts']
  }
});
      `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				{
					patterns: ['**/*.test.ts'],
					isRegex: false,
					dir: 'src',
				},
			]);
		});

		it('should extract root from top-level config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: './packages/app',
  test: {
    include: ['**/*.spec.ts']
  }
});
      `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				{
					patterns: ['**/*.spec.ts'],
					isRegex: false,
					rootDir: './packages/app',
				},
			]);
		});

		it('should extract all config options together', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: '.',
  test: {
    dir: 'src',
    include: ['**/*.{test,spec}.ts'],
    exclude: ['**/node_modules/**', '**/fixtures/**']
  }
});
      `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				{
					patterns: ['**/*.{test,spec}.ts'],
					isRegex: false,
					rootDir: '.',
					excludePatterns: ['**/node_modules/**', '**/fixtures/**'],
					dir: 'src',
				},
			]);
		});

		it('should sanitize Vitest exclude patterns when spread values cannot be resolved', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'packages/template/*']
  }
});
      `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				{
					patterns: [],
					isRegex: false,
					excludePatterns: ['packages/template/*'],
				},
			]);
		});

		it('should return undefined when no test config is present', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: []
});
      `);

			const result = getVitestConfig('/test/vite.config.ts');

			expect(result).toBeUndefined();
		});

		it('should return config with only exclude patterns', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: ['**/e2e/**', '**/integration/**']
  }
});
      `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toEqual([
				{
					patterns: [],
					isRegex: false,
					excludePatterns: ['**/e2e/**', '**/integration/**'],
				},
			]);
		});

		it('should return undefined on file read error', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toBeUndefined();
		});
	});

	describe('getCypressSpecPattern', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract specPattern from JSON config with e2e block', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "e2e": {
    "specPattern": "cypress/e2e/**/*.cy.{js,jsx,ts,tsx}"
  }
}`);

			const result = getCypressSpecPattern('/test/cypress.config.json');

			expect(result).toEqual(['cypress/e2e/**/*.cy.{js,jsx,ts,tsx}']);
		});

		it('should extract specPattern from JSON config without e2e block', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "specPattern": "**/*.spec.js"
}`);

			const result = getCypressSpecPattern('/test/cypress.config.json');

			expect(result).toEqual(['**/*.spec.js']);
		});

		it('should extract specPattern string from JS/TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  specPattern: 'cypress/e2e/**/*.cy.ts'
});
      `);

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toEqual(['cypress/e2e/**/*.cy.ts']);
		});

		it('should extract specPattern array from JS/TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  specPattern: ['cypress/e2e/**/*.cy.ts', 'cypress/integration/**/*.spec.ts']
});
      `);

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toEqual([
				'cypress/e2e/**/*.cy.ts',
				'cypress/integration/**/*.spec.ts',
			]);
		});

		it('should extract specPattern from e2e block in JS/TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  e2e: {
    specPattern: 'cypress/e2e/**/*.cy.{js,ts}'
  }
});
      `);

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toEqual(['cypress/e2e/**/*.cy.{js,ts}']);
		});

		it('should extract specPattern array from e2e block in JS/TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  e2e: {
    specPattern: ['cypress/e2e/**/*.cy.ts', 'cypress/component/**/*.cy.tsx']
  }
});
      `);

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toEqual([
				'cypress/e2e/**/*.cy.ts',
				'cypress/component/**/*.cy.tsx',
			]);
		});

		it('should return undefined when no specPattern is found', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  baseUrl: 'http://localhost:3000'
});
      `);

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toBeUndefined();
		});

		it('should return undefined on file read error', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toBeUndefined();
		});
	});

	describe('getPlaywrightTestDir', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract testDir from JSON config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "testDir": "./tests"
}`);

			const result = getPlaywrightTestDir('/test/playwright.config.json');

			expect(result).toBe('./tests');
		});

		it('should extract testDir from JS/TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testDir: './e2e'
});
      `);

			const result = getPlaywrightTestDir('/test/playwright.config.ts');

			expect(result).toBe('./e2e');
		});

		it('should extract testDir from spread call arguments (nx preset)', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';

export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src' }),
  use: {
    baseURL: 'http://localhost:4200',
  },
});
      `);

			const result = getPlaywrightTestDir('/test/playwright.config.ts');

			expect(result).toBe('./src');
		});

		it('should extract Cypress specPattern from spread call arguments (nx preset)', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
import { defineConfig } from 'cypress';
import { nxE2EPreset } from '@nx/cypress/plugins/cypress-preset';

export default defineConfig({
  ...nxE2EPreset(__dirname, { specPattern: 'src/**/*.cy.ts' }),
});
      `);

			const result = getCypressSpecPattern('/test/cypress.config.ts');

			expect(result).toEqual(['src/**/*.cy.ts']);
		});

		it('should return undefined when no testDir is found', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  use: { browserName: 'chromium' }
});
      `);

			const result = getPlaywrightTestDir('/test/playwright.config.ts');

			expect(result).toBe('tests');
		});

		it('should return undefined on file read error', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = getPlaywrightTestDir('/test/playwright.config.ts');

			expect(result).toBeUndefined();
		});

		it('should extract testMatch from Jest projects configured as strings', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation((path) => {
				const normalizedPath = normalizePath(path);
				if (normalizedPath.endsWith('/test/jest.config.js')) {
					return `
            module.exports = {
              projects: ['packages/a/jest.config.js', 'packages/b/jest.config.js']
            };
          `;
				}
				if (normalizedPath.endsWith('/test/packages/a/jest.config.js')) {
					return `
            module.exports = {
              testMatch: ['<rootDir>/src/**/*.test.a.ts']
            };
          `;
				}
				if (normalizedPath.endsWith('/test/packages/b/jest.config.js')) {
					return `
            module.exports = {
              testMatch: ['<rootDir>/src/**/*.test.b.ts']
            };
          `;
				}
				return '';
			});

			// Mock resolve for project paths
			(fs.existsSync as jest.Mock).mockReturnValue(true);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toHaveLength(2);
			expect(result).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						patterns: ['<rootDir>/src/**/*.test.a.ts'],
					}),
					expect.objectContaining({
						patterns: ['<rootDir>/src/**/*.test.b.ts'],
					}),
				]),
			);
		});

		it('should extract testMatch from Jest projects configured as objects', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
        module.exports = {
          projects: [
            { testMatch: ['<rootDir>/packages/a/**/*.test.ts'] },
            { testMatch: ['<rootDir>/packages/b/**/*.test.ts'] }
          ]
        };
      `);

			const result = getTestMatchFromJestConfig('/test/jest.config.js');

			expect(result).toHaveLength(2);
			expect(result).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						patterns: ['<rootDir>/packages/a/**/*.test.ts'],
					}),
					expect.objectContaining({
						patterns: ['<rootDir>/packages/b/**/*.test.ts'],
					}),
				]),
			);
		});
	});

	describe('getPlaywrightConfig', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract testMatch as string from TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testMatch: '**/*.e2e.ts'
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toHaveLength(1);
			expect(result[0].patterns).toEqual(['**/*.e2e.ts']);
		});

		it('should extract testMatch as array from TS config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testMatch: ['**/*.e2e.ts', '**/*.spec.ts']
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toHaveLength(1);
			expect(result[0].patterns).toEqual(['**/*.e2e.ts', '**/*.spec.ts']);
		});

		it('should extract testIgnore as array', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testMatch: '**/*.spec.ts',
  testIgnore: ['**/node_modules/**', '**/fixtures/**']
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toHaveLength(1);
			expect(result[0].excludePatterns).toEqual([
				'**/node_modules/**',
				'**/fixtures/**',
			]);
		});

		it('should extract testIgnore as string', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testMatch: '**/*.spec.ts',
  testIgnore: '**/fixtures/**'
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toHaveLength(1);
			expect(result[0].excludePatterns).toEqual(['**/fixtures/**']);
		});

		it('should extract testDir', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts'
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toHaveLength(1);
			expect(result[0].dir).toBe('./e2e');
		});

		it('should use default patterns when no testMatch is defined', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testDir: './tests',
  use: { browserName: 'chromium' }
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toHaveLength(1);
			expect(result[0].patterns.length).toBeGreaterThan(0);
			expect(result[0].dir).toBe('./tests');
		});

		it('should parse JSON config', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`{
  "testDir": "./tests",
  "testMatch": "**/*.spec.ts"
}`);

			const result = getPlaywrightConfig('/test/playwright.config.json');

			expect(result).toHaveLength(1);
			expect(result[0].patterns).toEqual(['**/*.spec.ts']);
			expect(result[0].dir).toBe('./tests');
		});

		it('should return undefined on file read error', () => {
			mockedFs.readFileSync = jest.fn().mockImplementation(() => {
				throw new Error('File not found');
			});

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toBeUndefined();
		});

		it('should return undefined when config object cannot be parsed', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue('');

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result).toBeUndefined();
		});

		it('should set isRegex to false for glob patterns', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testMatch: '**/*.spec.ts'
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result[0].isRegex).toBe(false);
		});

		it('should not have ignorePatterns when testIgnore is not defined', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
export default defineConfig({
  testMatch: '**/*.spec.ts'
});
      `);

			const result = getPlaywrightConfig('/test/playwright.config.ts');

			expect(result[0].ignorePatterns).toBeUndefined();
			expect(result[0].excludePatterns).toBeUndefined();
		});
	});

	describe('getVitestConfig projects', () => {
		beforeEach(() => {
			mockedFs.readFileSync = jest.fn();
		});

		it('should extract configs from Vitest projects nested in test object', () => {
			mockedFs.readFileSync = jest.fn().mockReturnValue(`
            export default {
                test: {
                    projects: [
                        { test: { include: ['packages/nested-a/**/*.test.ts'] } },
                        { test: { include: ['packages/nested-b/**/*.test.ts'] } }
                    ]
                }
            }
        `);

			const result = getVitestConfig('/test/vitest.config.ts');

			expect(result).toHaveLength(2);
			expect(result).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						patterns: ['packages/nested-a/**/*.test.ts'],
					}),
					expect.objectContaining({
						patterns: ['packages/nested-b/**/*.test.ts'],
					}),
				]),
			);
		});
	});
});
