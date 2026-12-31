---
description: >-
  Alle Seiten der Doku zu Jest Runner: installieren und benutzen, Einstellungen, Rezepte, Fehlersuche
  und wie die Erweiterung innen funktioniert.
---

# Übersicht { #documentation }

Neu hier? Beginne mit den [ersten Schritten](../getting-started.md). Die Kurzfassung steht in der
[README auf GitHub](https://github.com/firsttris/vscode-jest-runner#readme), alles hier gibt es auch
[als Website mit Suche](https://firsttris.github.io/vscode-jest-runner/de/). Die verlinkten Seiten sind auf Englisch.

<img src="../screenshots/codelens-dark.png" alt="Jest Runner in VS Code: Run und Debug über jedem Test einer Jest-Datei, dazu das Terminal mit 6 bestandenen Tests nach einem Klick auf Run" width="900">

## Anleitung { #user-guide }

| | |
|---|---|
| [Erste Schritte](../getting-started.md) | Installieren und den ersten Test starten |
| [Tests ausführen und debuggen](../usage.md) | Test-Explorer, Befehle, Tastenkürzel, Watch-Modus, Snapshots, Coverage |
| [Unterstützte Test-Frameworks](../frameworks.md) | Jest, Vitest, Playwright, Rstest, Bun, Deno, Node.js |
| [Einstellungen](../configuration.md) | Jede Einstellung `jestrunner.*` mit ihrem Standardwert |
| [Rezepte](../recipes.md) | Monorepos, mehrere Konfigurationen, Create React App, nvm, ESM, eigene Befehle |
| [Fehlersuche und FAQ](../troubleshooting.md) | Tests fehlen, falsches Framework, kein Ergebnis, kein Breakpoint |

## Interna { #internals }

| | |
|---|---|
| [Architektur](../architecture.md) | Das große Ganze |
| [Test-Erkennung](../internals/test-detection.md) | Zu welchem Framework eine Datei gehört |
| [Konfigurationsdateien lesen](../internals/config-parsing.md) | Wie `jest.config.*` und andere gelesen werden, ohne sie auszuführen |
| [Testdateien lesen](../internals/test-parsing.md) | Von `describe` und `it` zum Testbaum |
| [Befehle bauen und ausführen](../internals/execution.md) | Argumente, Terminal und Kindprozesse, Windows |
| [Reporter und Ergebnisse](../internals/results.md) | Wie Ergebnisse in den Test-Explorer kommen |
| [Test-Explorer](../internals/test-explorer.md) | Tests finden, Dateien beobachten, Run-Profile |
| [Debugging](../internals/debugging.md) | Debug-Konfigurationen je Framework |
| [Coverage](../internals/coverage.md) | Istanbul-JSON und LCOV |
| [Modulübersicht](../internals/module-reference.md) | Jede Quelldatei und wer sie benutzt |
| [Entwicklung und Release](../development.md) | Bauen, testen, CI, Release, Konventionen |
