// docs/ as a website at https://firsttris.github.io/vscode-jest-runner/; most of it comes from
// @speicherstadt/docs (Speicherstadt/bausteine). .github/workflows/docs.yml publishes it.
import { docsConfig } from "@speicherstadt/docs";
import { defineConfig } from "astro/config";
import { nav } from "./src/nav.ts";
import { DESCRIPTION, LANGUAGES, MARKETPLACE, OPEN_VSX, REPO, SITE, structuredData } from "./src/site.ts";

// The preview picture of a shared link (docs/assets/social-preview.png)
const preview = [
  ["property", "og:image:width", "1280"],
  ["property", "og:image:height", "640"],
  [
    "property",
    "og:image:alt",
    "Jest Runner for VS Code: Run and Debug above each test, the Test Explorer, and the supported frameworks Jest, Vitest, Playwright, Rstest, Bun, Deno and Node.js",
  ],
] as const;

export default defineConfig(
  docsConfig({
    site: SITE,
    title: "Jest Runner for VS Code",
    description: DESCRIPTION,
    languages: LANGUAGES,
    // The extension's colour (package.json, galleryBanner); as text 6.4:1 on white, 7:1 on black
    accent: { light: "#99425b", dark: "#e0719a", button: true },
    repo: REPO,
    nav,
    footer: {
      claim: { en: "Run and debug a single test in VS Code.", de: "Einen einzelnen Test in VS Code ausführen und debuggen." },
      columns: [],
      legal: {
        text: {
          en: "MIT License · Jest, Vitest, Playwright, Rstest, Bun, Deno and Node.js are trademarks of their respective owners. This project is not affiliated with them.",
          de: "MIT-Lizenz · Jest, Vitest, Playwright, Rstest, Bun, Deno und Node.js sind Marken ihrer jeweiligen Inhaber. Dieses Projekt ist nicht mit ihnen verbunden.",
        },
        links: [],
      },
    },
    // What the old site served from docs/
    files: ["Banner.png", "screenshots/*.png", "assets/*.png"],
    previewImage: "assets/social-preview.png",
    structuredData,
    starlight: {
      logo: { src: "../docs/assets/icon.png" },
      favicon: "/assets/icon.png",
      // The package assumes the branch "main"
      editLink: { baseUrl: `${REPO}/edit/master/website/` },
      social: [
        { icon: "github", label: "Source code on GitHub", href: REPO },
        { icon: "vscode", label: "Install from the Visual Studio Marketplace", href: MARKETPLACE },
        { icon: "puzzle", label: "Install from Open VSX", href: OPEN_VSX },
      ],
      head: preview.map(([key, name, content]) => ({ tag: "meta", attrs: { [key]: name, content } })),
      customCss: ["./src/styles/start.css"],
    },
  }),
);
