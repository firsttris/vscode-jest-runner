import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const { contributes } = JSON.parse(
	readFileSync(join(__dirname, '../../package.json'), 'utf8'),
);

describe('explorer context menu', () => {
	const whens: string[] = contributes.menus['explorer/context'].map(
		(entry: { when?: string }) => entry.when ?? '',
	);

	/** Evaluates the `a || key =~ /regex/` clauses these entries use. */
	const isShown = (when: string, path: string, isFolder = false) =>
		when.split(' || ').some((clause) => {
			if (clause === 'explorerResourceIsFolder') return isFolder;
			const match = /^(resourceFilename|resourcePath) =~ \/(.*)\/$/.exec(
				clause,
			);
			if (!match) throw new Error(`Unexpected clause: ${clause}`);
			const value =
				match[1] === 'resourcePath' ? path : path.split(/[\\/]/).pop();
			return new RegExp(match[2]).test(value ?? '');
		});

	it('has the same condition for run and debug', () => {
		expect(whens).toHaveLength(2);
		expect(whens[0]).toBe(whens[1]);
	});

	it.each([
		'/p/cart.test.ts',
		'/p/cart.spec.jsx',
		'/p/cart.test.mts',
		'/p/app.e2e-spec.ts',
		'/p/cart_test.ts',
		'/p/__tests__/cart.js',
		'C:\\p\\__tests__\\sub\\cart.tsx',
	])('is shown for %s', (path) => {
		expect(isShown(whens[0], path)).toBe(true);
	});

	it.each([
		'/p/cart.ts',
		'/p/README.md',
		'/p/latest.js',
		'/p/cart.test.ts.snap',
		'/p/__tests__/data.json',
	])('is hidden for %s', (path) => {
		expect(isShown(whens[0], path)).toBe(false);
	});

	it('is shown for folders', () => {
		expect(isShown(whens[0], '/p/src', true)).toBe(true);
	});
});

it('names no single framework in the command titles', () => {
	for (const { title } of contributes.commands) {
		expect(title).not.toMatch(/jest/i);
	}
});
