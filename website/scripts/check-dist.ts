/**
 * Checks the built website; what is checked is in @speicherstadt/docs/check: links and anchors, the data for search
 * engines, noindex only on 404, Markdown left as text, the date under every page, no fonts from elsewhere.
 */
import { join } from "node:path";
import { runCheck } from "@speicherstadt/docs/check";
import { LANGUAGES, SITE } from "../src/site.ts";

await runCheck(join(import.meta.dirname, "../dist"), {
  site: SITE,
  languages: Object.keys(LANGUAGES),
  required: [
    ["index.html", "application/ld+json"],
    ["de/index.html", "application/ld+json"],
    // The start page is the product page
    ["index.html", `class="showcase-hero"`],
  ],
});
