import type { Nav } from "@speicherstadt/docs";

/**
 * The sidebar: file without .md, then its English and German name, also the title of a page without its own `title:`.
 * A new page in docs/ is added here.
 */
export const nav: Nav = [
  ["index", "Start", "Start"],
  ["overview", "Overview", "Übersicht"],
  {
    label: ["User Guide", "Anleitung"],
    items: [
      ["getting-started", "Getting Started", "Erste Schritte"],
      ["usage", "Running & Debugging Tests", "Tests ausführen und debuggen"],
      ["frameworks", "Supported Test Frameworks", "Unterstützte Test-Frameworks"],
      ["configuration", "Settings Reference", "Einstellungen"],
      ["recipes", "Recipes", "Rezepte"],
      ["troubleshooting", "Troubleshooting & FAQ", "Fehlersuche und FAQ"],
    ],
  },
  {
    label: ["Internals", "Interna"],
    items: [
      ["architecture", "Architecture", "Architektur"],
      ["internals/test-detection", "Test Detection", "Test-Erkennung"],
      ["internals/config-parsing", "Config File Parsing", "Konfigurationsdateien lesen"],
      ["internals/test-parsing", "Test File Parsing", "Testdateien lesen"],
      ["internals/execution", "Command Building & Execution", "Befehle bauen und ausführen"],
      ["internals/results", "Reporters & Result Matching", "Reporter und Ergebnisse"],
      ["internals/test-explorer", "Test Explorer", "Test-Explorer"],
      ["internals/debugging", "Debugging", "Debugging"],
      ["internals/coverage", "Coverage", "Coverage"],
      ["internals/module-reference", "Module Reference", "Modulübersicht"],
      ["development", "Development & Release", "Entwicklung und Release"],
    ],
  },
];
