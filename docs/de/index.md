---
title: Einen einzelnen Test in VS Code ausführen und debuggen
description: >-
  Jest Runner setzt in VS Code Run und Debug über jeden Test: Jest, Vitest, Playwright, Rstest, Bun,
  Deno und der Node.js-Test-Runner, mit Test-Explorer, Coverage und Watch-Modus. Ohne Konfiguration.
hide:
  - navigation
  - toc
---

<!-- Die deutsche Fassung von ../index.md: gleiche Anker, gleiche Bilder. Die verlinkten Seiten
     gibt es nur auf Englisch. -->

<div class="showcase-hero" markdown>

<p class="showcase-kicker">Erweiterung für Visual Studio Code</p>

# Führ genau den Test aus, den du gerade ansiehst. { #run-the-one-test-you-are-looking-at }

<p class="showcase-claim">Run und Debug über jedem Test, für Jest, Vitest, Playwright, Rstest, Bun, Deno
und den Node.js-Test-Runner. Ein Klick startet den Test-Runner deines Projekts mit deiner Konfiguration
im Terminal oder im Debugger.</p>

[Aus dem Marketplace installieren](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner){ .md-button .md-button--primary } [Quellcode auf GitHub](https://github.com/firsttris/vscode-jest-runner){ .md-button }

<p class="showcase-hinweis" markdown>Kostenlos und quelloffen (MIT), auch auf [Open VSX](https://open-vsx.org/extension/firsttris/vscode-jest-runner) für VSCodium, Cursor und Windsurf. [Alle Seiten im Überblick](overview.md)</p>

</div>

<div class="showcase-shot showcase-shot--hero" markdown>
![VS Code mit einer Jest-Testdatei: Run und Debug über dem describe-Block und jedem Test, darunter das Terminal nach einem Klick auf Run mit 6 bestandenen Tests](../screenshots/codelens.png#only-light){ width="1440" height="900" }
![VS Code mit einer Jest-Testdatei: Run und Debug über dem describe-Block und jedem Test, darunter das Terminal nach einem Klick auf Run mit 6 bestandenen Tests](../screenshots/codelens-dark.png#only-dark){ width="1440" height="900" }
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">Test Explorer</span>

## Alle Tests in einem Baum { #every-test-in-one-tree }

Ordner, Dateien, `describe`-Blöcke und Tests in der Ansicht „Testen“, mit Ausführen, Debuggen und
Coverage an jedem Knoten und dem Ergebnis an der Zeile im Editor. `it.each` bekommt einen Eintrag pro
Zeile, mit eingesetzten `%s` und `$name`. Wenn du eine Datei speicherst oder eine Konfiguration änderst,
aktualisiert sich der Baum.

[Tests ausführen und debuggen](../usage.md#test-explorer)
</div>
<div class="showcase-shot" markdown>
![Die Ansicht „Testen“ in VS Code: der Baum aus src, cart.test.js und dem Cart-Block mit sechs bestandenen Tests, drei davon Zeilen von it.each, daneben die Testdatei mit grünen Häkchen am Rand](../screenshots/explorer.png#only-light){ width="1440" height="900" loading="lazy" }
![Die Ansicht „Testen“ in VS Code: der Baum aus src, cart.test.js und dem Cart-Block mit sechs bestandenen Tests, drei davon Zeilen von it.each, daneben die Testdatei mit grünen Häkchen am Rand](../screenshots/explorer-dark.png#only-dark){ width="1440" height="900" loading="lazy" }
</div>
</div>

<div class="showcase-feature showcase-feature--flip" markdown>
<div markdown>
<span class="showcase-kicker">Debug</span>

## Am Breakpoint anhalten, nicht beim Einrichten { #stop-at-the-breakpoint-not-at-the-setup }

**Debug** über einem Test startet den VS-Code-Debugger nur mit diesem Test: Breakpoints, Variablen und
Aufrufliste, ohne eine Launch-Konfiguration zu schreiben. Jest, Vitest, Playwright, Rstest, Deno und
Node.js nutzen den eingebauten JavaScript-Debugger, Bun seine eigene Erweiterung.

[Debugging](../internals/debugging.md)
</div>
<div class="showcase-shot" markdown>
![VS Code hält an einem Breakpoint in einem Jest-Test: die Zeile expect(total).toBe(34) ist hervorgehoben, die Variable total = 34 steht in der Ansicht „Variablen“, links die Aufrufliste](../screenshots/debug.png#only-light){ width="1440" height="900" loading="lazy" }
![VS Code hält an einem Breakpoint in einem Jest-Test: die Zeile expect(total).toBe(34) ist hervorgehoben, die Variable total = 34 steht in der Ansicht „Variablen“, links die Aufrufliste](../screenshots/debug-dark.png#only-dark){ width="1440" height="900" loading="lazy" }
</div>
</div>

<div class="showcase-feature" markdown>
<div markdown>
<span class="showcase-kicker">Coverage</span>

## Die Zeile, die kein Test erreicht { #the-line-no-test-reaches }

Das Profil **Coverage** im Test-Explorer liest den Bericht deines Frameworks zurück in VS Code:
abgedeckte und verfehlte Zeilen im Editor, Prozentwerte pro Datei in der Ansicht „Testabdeckung“. Für
Jest, Vitest, Rstest, Bun, Deno und Node.js.

[Coverage](../usage.md#coverage)
</div>
<div class="showcase-shot" markdown>
![VS Code nach einem Coverage-Lauf: cart.js mit grün markierten abgedeckten Zeilen und einer rot markierten verfehlten Zeile, die Ansicht „Testabdeckung“ mit 90,48 % für cart.js](../screenshots/coverage.png#only-light){ width="1440" height="900" loading="lazy" }
![VS Code nach einem Coverage-Lauf: cart.js mit grün markierten abgedeckten Zeilen und einer rot markierten verfehlten Zeile, die Ansicht „Testabdeckung“ mit 90,48 % für cart.js](../screenshots/coverage-dark.png#only-dark){ width="1440" height="900" loading="lazy" }
</div>
</div>

<div class="showcase-center" markdown>

<span class="showcase-kicker">Frameworks</span>

## Sieben Test-Runner, pro Datei erkannt { #seven-test-runners-detected-per-file }

</div>

<div class="showcase-cards" markdown>
<div markdown>
**Jest**

`jest.config.*`, der Schlüssel `jest` in `package.json`, `projects`, `testMatch` und `testRegex`.
[Jest](../frameworks.md#jest)
</div>
<div markdown>
**Vitest**

`vitest.config.*` oder `vite.config.*` mit Abschnitt `test`, `include`, `exclude` und Projekte.
[Vitest](../frameworks.md#vitest)
</div>
<div markdown>
**Playwright**

Importe von `@playwright/test` und `playwright.config.*` mit `testDir`; gefiltert mit `-g`.
[Playwright](../frameworks.md#playwright)
</div>
<div markdown>
**Rstest**

Importe von `@rstest/core` und `rstest.config.*` mit `include`, `exclude` und Projekten.
[Rstest](../frameworks.md#rstest)
</div>
<div markdown>
**Bun**

Importe von `bun:test` und `bun.lock`; Debuggen über die Bun-Erweiterung.
[Bun](../frameworks.md#bun)
</div>
<div markdown>
**Deno**

`Deno.test`, `@std/assert` und `deno.json` mit `test.include`; BDD mit `describe` und `it`.
[Deno](../frameworks.md#deno)
</div>
<div markdown>
**Node.js-Test-Runner**

Importe von `node:test`, mit eigenem Reporter und TAP als Rückfall.
[Node.js](../frameworks.md#nodejs-test-runner)
</div>
<div markdown>
**Und was sie verpackt**

Create React App, Nx, Next.js, NestJS, Vite und TanStack Start, wo nötig mit eigenem Befehl.
[Rezepte](../recipes.md)
</div>
</div>

<div class="showcase-center" markdown>

## Und warum Jest Runner? { #and-why-jest-runner }

<p class="showcase-claim">Er führt genau den Test aus, den du verlangst, so wie deine CI ihn ausführt.</p>

</div>

<div class="showcase-cards showcase-cards--sechs" markdown>
<div markdown>
**Die echte CLI**

Dein `jest`, `vitest` oder `playwright` aus `node_modules`, mit deiner Konfiguration. Nichts wird nachgebaut.
</div>
<div markdown>
**Ohne Konfiguration**

Die Konfigurationsdateien werden gelesen, um die Tests zu finden; die meisten Projekte brauchen keine einzige Einstellung.
</div>
<div markdown>
**Läuft, wenn du klickst**

Beim Speichern laufen Tests erst erneut, wenn du den Watch-Modus oder die fortlaufende Ausführung einschaltest.
</div>
<div markdown>
**Monorepos**

Eine Konfiguration pro Paket, Jest und Vitest nebeneinander, Zuordnungen von Globs zu Konfigurationen.
[Rezepte](../recipes.md#monorepo-with-jest-and-vitest-packages)
</div>
<div markdown>
**Windows, macOS, Linux**

Quoting für PowerShell, cmd.exe und Git Bash, auf allen drei Ende-zu-Ende getestet.
</div>
<div markdown>
**Open Source**

MIT-Lizenz; Issues und Pull Requests sind willkommen. [Entwicklung](../development.md)
</div>
</div>

<div class="showcase-hero" markdown>

## Deine Tests. <span class="showcase-akzent">Einen Klick entfernt.</span> { #your-tests-one-click-away }

<p class="showcase-claim">Installiere die Erweiterung über die Ansicht „Erweiterungen“ (suche nach Jest Runner) oder über die Befehlszeile und öffne dann eine Testdatei:</p>

```bash
code --install-extension firsttris.vscode-jest-runner
```

[Aus dem Marketplace installieren](https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner){ .md-button .md-button--primary } [Erste Schritte](../getting-started.md){ .md-button }

</div>
