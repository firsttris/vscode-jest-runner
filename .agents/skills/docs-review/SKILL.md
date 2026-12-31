---
name: docs-review
description: "Independent review of changed Markdown (docs, README, skills, AGENTS.md, CLAUDE.md): is it true, short, inviting and in one place? For every pull request that changes Markdown, before the merge."
---

# Docs review

As much as needed, as little as possible. A finding needs a quote and evidence against it: file and line in the code,
the source, or the other place in the repository. Wording is a matter of taste and not a finding.

The start page (`docs/index.md` and its translation) advertises the project: steps 2 and 3 do not apply to it.

## 0. Who reviews?

Not the session that wrote the text. If you did, start a fresh agent with this skill and the pull request's number,
without your own opinion.

## 1. Is it true?

- For every statement about the project, find the place in the code: label, function, path, setting, default.
- Run commands that change nothing. Paths, scripts and skills that are named must exist.

## 2. Is it short?

Strike every new or changed sentence as a trial. If no information is missing afterwards, it is a finding:

- announcements ("This page describes …") and summaries that repeat the paragraph;
- the same statement twice on a page;
- filler words, and numbers that go stale with every change (line counts, number of tests);
- internals on a page for users that change nothing for what the reader does or decides;
- a long paragraph with several cases or steps: make it a list.

Never strike commands, settings, defaults, limits, requirements, links, front matter, or warnings about security, law and data
loss.

## 3. Is it inviting?

Someone who comes with a question finds the answer by scanning. A wall of text is a finding:

- The page starts with what the reader can do or gets, in one or two sentences, then the most common case. Special cases, background
  and internals come last, behind a link or in `<details>`.
- One thought per paragraph, about three lines on a wide screen. Several things of a kind are a list, options with the same fields a table,
  steps a numbered list with the command below.
- Headings name what the reader looks for ("Add a password"), every screen of text has one.
- Address the reader, use the words the app shows, explain a technical term or leave it out on pages for users.
- A picture, diagram or example where it saves a paragraph; a warning in a box, not in the middle of a sentence. Not everything is a box.

## 4. Is it in one place?

- Search the key terms with `git grep -n -i "<term>" -- '*.md'`. A rule written out twice is a finding: it stays in the
  right place, the other one links there.
- What applies and why: `docs/`. What an agent does: a skill. How a script decides: a comment in the script.
  `AGENTS.md` and `CLAUDE.md`: only where to look and what must never happen. README: the short version with a link.
- If a rule changes, every place that names it changes too.

## 5. The website

- A new page has a `description:` in its front matter and an entry in `website/src/nav.ts`.
- The start page and the overview exist in German and English; a change goes into both in the same pull request.
- Build and check pass: `bun run build` and `bun run check:dist` in `website/`.

## 6. Report

One comment on the pull request, also without findings: per finding the quote, the evidence and what applies instead.
