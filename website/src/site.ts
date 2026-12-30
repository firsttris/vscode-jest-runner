/** What the website says about itself, for astro.config.ts, the content collection and the check. */
export const SITE = "https://firsttris.github.io/vscode-jest-runner";
export const REPO = "https://github.com/firsttris/vscode-jest-runner";
export const MARKETPLACE = "https://marketplace.visualstudio.com/items?itemName=firsttris.vscode-jest-runner";
export const OPEN_VSX = "https://open-vsx.org/extension/firsttris/vscode-jest-runner";

export const LANGUAGES = { en: "English", de: "Deutsch" };

export const DESCRIPTION =
  "Jest Runner: run and debug Jest, Vitest, Playwright, Rstest, Bun, Deno and Node.js tests in Visual Studio Code. CodeLens, Test Explorer, coverage, watch mode and monorepo support, with zero configuration.";

/** https://schema.org/SoftwareApplication on the start page: the extension as a free application */
const application = (lang: string, description: string) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Jest Runner",
  alternateName: "vscode-jest-runner",
  url: `${SITE}/${lang === "en" ? "" : `${lang}/`}`,
  description,
  applicationCategory: "DeveloperApplication",
  applicationSubCategory: "Visual Studio Code extension",
  operatingSystem: "Windows, macOS, Linux",
  // Renovate keeps this wording up to date (.github/renovate.json5)
  softwareRequirements: "VS Code 1.100 or newer",
  inLanguage: lang,
  isAccessibleForFree: true,
  license: "https://opensource.org/licenses/MIT",
  downloadUrl: MARKETPLACE,
  installUrl: `${SITE}/getting-started.html`,
  codeRepository: REPO,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
});

export const structuredData = {
  en: application("en", DESCRIPTION),
  de: application(
    "de",
    "Jest Runner: Tests mit Jest, Vitest, Playwright, Rstest, Bun, Deno und Node.js in Visual Studio Code ausführen und debuggen. CodeLens, Test-Explorer, Coverage, Watch-Modus und Monorepos, ohne Konfiguration.",
  ),
};
