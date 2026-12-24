import { isAbsolute, resolve } from 'node:path';
import * as vscode from 'vscode';
import * as Settings from '../config/Settings';
import { testFrameworks } from '../testDetection/frameworkDefinitions';

export class TestConfigWatcher {
	private readonly _onDidChange = new vscode.EventEmitter<void>();
	public readonly onDidChange = this._onDidChange.event;

	private disposables: vscode.Disposable[] = [];
	private customConfigWatchers: vscode.FileSystemWatcher[] = [];

	constructor() {
		this.setupConfigurationWatcher();
	}

	private setupConfigurationWatcher(): void {
		const configWatcher = vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration('jestrunner')) {
				this.refreshCustomConfigWatchers();
				this._onDidChange.fire();
			}
		});

		this.disposables.push(configWatcher);

		const configFiles = new Set(testFrameworks.flatMap((f) => f.configFiles));
		const watcher = vscode.workspace.createFileSystemWatcher(
			`**/{${[...configFiles].join(',')}}`,
		);
		const handleConfigChange = (uri: vscode.Uri) => {
			// An install writes thousands of these; the project's own
			// package.json or lockfile changes with it.
			if (!/[\\/]node_modules[\\/]/.test(uri.fsPath)) {
				this._onDidChange.fire();
			}
		};
		watcher.onDidChange(handleConfigChange);
		watcher.onDidCreate(handleConfigChange);
		watcher.onDidDelete(handleConfigChange);
		this.disposables.push(watcher);

		this.refreshCustomConfigWatchers();
	}

	private refreshCustomConfigWatchers(): void {
		this.customConfigWatchers.forEach((w) => void w.dispose());
		this.customConfigWatchers = [];

		// Resolved like ConfigResolver does: relative to the projectPath of
		// each workspace folder.
		const resolvedPaths = new Set<string>();
		const folderPaths = vscode.workspace.workspaceFolders?.map(
			(f) => f.uri.fsPath,
		) ?? [undefined];
		for (const folderPath of folderPaths) {
			const projectPath = Settings.getProjectPath(folderPath) || '';
			for (const config of [
				Settings.getJestConfigPath(folderPath),
				Settings.getVitestConfigPath(folderPath),
				Settings.getPlaywrightConfigPath(folderPath),
			]) {
				const configPaths =
					typeof config === 'object' ? Object.values(config ?? {}) : [config];
				for (const configPath of configPaths) {
					if (!configPath) continue;
					resolvedPaths.add(
						isAbsolute(configPath)
							? configPath
							: resolve(folderPath ?? '', projectPath, configPath),
					);
				}
			}
		}

		const handleConfigChange = () => this._onDidChange.fire();
		for (const resolvedPath of resolvedPaths) {
			const watcher = vscode.workspace.createFileSystemWatcher(resolvedPath);
			watcher.onDidChange(handleConfigChange);
			watcher.onDidCreate(handleConfigChange);
			watcher.onDidDelete(handleConfigChange);
			this.customConfigWatchers.push(watcher);
		}
	}

	public dispose(): void {
		this.disposables.forEach((d) => void d.dispose());
		this.customConfigWatchers.forEach((w) => void w.dispose());
		this._onDidChange.dispose();
	}
}
