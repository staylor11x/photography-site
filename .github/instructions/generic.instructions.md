---
description: "General repository guidance for the photography site project. Applies to planning docs, site code, content, and repository automation files."
---

# Photography Site Repository Guidance

## Project priorities

- Build the site in phases and protect the agreed Phase 1 boundary.
- Prefer simple, readable, maintainable implementation over novelty.
- Keep the editorial, minimal aesthetic intentional and restrained.
- Accessibility, performance, and mobile behavior are not optional polish tasks.

## Delivery rules

- Follow the design specifications in the repository root/docs when sequencing work.
- Do not pull later-phase features into Phase 1 work unless the issue explicitly requires it.
- Treat the current repo state as scaffolding; do not assume an app framework or full site structure exists until created by an issue.

## Engineering guidance

- The intended stack (per spec) is Astro for a static-first site; confirm before introducing framework-specific scaffolding.
- Keep shared design decisions centralized in tokens, layout primitives, and structured content where possible.
- Prefer static generation and minimal client-side JavaScript; add interactivity only when it materially serves the photography.
- The photography site must remain independent from the main personal site and any personal photo archive/backup systems.
- Avoid heavyweight dependencies unless they materially improve delivery or maintainability.

## UX guidance

- The site should feel quiet, editorial, and personal.
- Photographs come first; interface elements must not compete for attention.
- Readability and image presentation beat visual effects.
- Mobile layouts and keyboard behavior must remain usable as features are added.

## Repo workflow

- Work from the active GitHub issue when one exists.
- Before starting a new issue, run the `start-new-issue` preflight required by `AGENTS.md`.
- After implementation, before committing or pushing, run the `finish-issue` completion flow required by `AGENTS.md`.
- Keep changes scoped to the issue being worked.
- Update documentation when a decision or workflow meaningfully changes.
- Do not invent repository scripts, templates, or conventions that do not exist unless the task explicitly includes creating them.
