export class CacheManager {
	private directoryFrameworkCache = new Map<string, Map<string, boolean>>();
	private fileFrameworkCache = new Map<
		string,
		{ framework: string; directory: string } | null
	>();

	public getFramework(
		directory: string,
		framework: string,
	): boolean | undefined {
		return this.directoryFrameworkCache.get(directory)?.get(framework);
	}

	public setFramework(
		directory: string,
		framework: string,
		value: boolean,
	): void {
		let frameworks = this.directoryFrameworkCache.get(directory);
		if (!frameworks) {
			frameworks = new Map();
			this.directoryFrameworkCache.set(directory, frameworks);
		}
		frameworks.set(framework, value);
	}

	public getFileFramework(
		filePath: string,
	): { framework: string; directory: string } | null | undefined {
		return this.fileFrameworkCache.get(filePath);
	}

	public setFileFramework(
		filePath: string,
		value: { framework: string; directory: string } | null,
	): void {
		this.fileFrameworkCache.set(filePath, value);
	}

	private configPathCache = new Map<string, string | undefined>();

	private importedFrameworksCache = new Map<string, ReadonlySet<string>>();

	private parsedConfigCache = new Map<string, unknown>();

	public getParsedConfig<T>(key: string, parse: () => T): T {
		if (!this.parsedConfigCache.has(key)) {
			this.parsedConfigCache.set(key, parse());
		}
		return this.parsedConfigCache.get(key) as T;
	}

	private directoryLookupCache = new Map<string, unknown>();

	/**
	 * What the config files in and above a directory say, shared by all files
	 * below it. Dropped as a whole when any config changes or is created.
	 */
	public getDirectoryLookup<T>(key: string, lookUp: () => T): T {
		if (!this.directoryLookupCache.has(key)) {
			this.directoryLookupCache.set(key, lookUp());
		}
		return this.directoryLookupCache.get(key) as T;
	}

	public getImportedFrameworks(
		filePath: string,
	): ReadonlySet<string> | undefined {
		return this.importedFrameworksCache.get(filePath);
	}

	public setImportedFrameworks(
		filePath: string,
		frameworks: ReadonlySet<string>,
	): void {
		this.importedFrameworksCache.set(filePath, frameworks);
	}

	/** Whether anything is cached for this file, including "not a test". */
	public hasFile(filePath: string): boolean {
		return (
			this.fileFrameworkCache.has(filePath) ||
			this.importedFrameworksCache.has(filePath)
		);
	}

	/** Whether a lookup is cached, including one that found no config. */
	public hasConfigPath(key: string): boolean {
		return this.configPathCache.has(key);
	}

	public getConfigPath(key: string): string | undefined {
		return this.configPathCache.get(key);
	}

	public setConfigPath(key: string, value: string | undefined): void {
		this.configPathCache.set(key, value);
	}

	public invalidateAll(): void {
		this.directoryFrameworkCache.clear();
		this.fileFrameworkCache.clear();
		this.configPathCache.clear();
		this.importedFrameworksCache.clear();
		this.parsedConfigCache.clear();
		this.directoryLookupCache.clear();
	}

	public invalidate(key: string): void {
		this.directoryFrameworkCache.delete(key);
		this.fileFrameworkCache.delete(key);
		this.importedFrameworksCache.delete(key);

		for (const cacheKey of this.configPathCache.keys()) {
			if (cacheKey.includes(key)) {
				this.configPathCache.delete(cacheKey);
			}
		}
	}
}

export const cacheManager = new CacheManager();
