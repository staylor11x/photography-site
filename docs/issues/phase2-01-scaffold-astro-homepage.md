# Scaffold Astro site and homepage collection index

## Context

Phase 2 needs a working technical foundation, but the repository currently contains only scaffolding and design specs. This issue creates the initial Astro site and a homepage collection index using sample content so there is immediate visual progress. It establishes the Phase 1 visual baseline (palette, typography, spacing, minimal header) without adding collection-page or deployment complexity.

**Phase:** Phase 2 — Technical foundation (visual baseline from Phase 1 spec)
**Agents:** Implementer, Documentation

---

## Acceptance criteria

1. An Astro site is scaffolded at the repository root without removing existing docs/specs (`docs/`, `.github/`, `README.md`, specs, `LICENSE`).
2. `npm install` and `npm run dev` start the site locally; `npm run build` completes successfully.
3. The homepage renders a minimal collection archive using local sample data from `content/collections/*.yaml` (at least 2 sample collections) with placeholder images under `public/images/`.
4. Each homepage card shows only a cover image, collection title, and year/date (no description/camera/location metadata).
5. The grid is orientation-aware by collection presentation metadata (landscape-led collections render as 2 columns, portrait-led as 3 columns on desktop) and collapses to 1 column on mobile.
6. The header is minimal (ST monogram only), non-sticky, and navigation is limited to what is needed (home/index link).
7. Base visual tokens/layout reflect Phase 1 direction: background `#F3F1EB`, text `#292929`/`#858585`, subtle divider `#E5E3DD`, generous whitespace, clean sans-serif UI with restrained serif accent available.
8. - [ ] All documentation affected by this change has been identified and updated

---

## Files likely affected

```
package.json
package-lock.json
astro.config.mjs
tsconfig.json
src/pages/index.astro
src/layouts/BaseLayout.astro
src/components/Header.astro
src/components/CollectionCard.astro
src/styles/global.css
content/collections/*.yaml
public/images/** (sample placeholders only)
public/favicon.svg
README.md
```

## Files to not touch

```
docs/photography-website-design-specification.md
docs/photography-website-phase-1-design-specification.md
docs/templates/issue-template.md
LICENSE
```

---

## Constraints

- Do not connect to the personal site, personal photo archive, DAS, RAW files, or backups.
- Do not add a CMS, database, auth, search, likes/comments, or lightbox.
- Do not pull Phase 2 collection-template validation/deploy work beyond what is needed for the homepage to render.
- Keep JavaScript minimal (prefer none beyond Astro defaults).
- Use sample/placeholder images only; no real personal archive images required.

---

## Definition of done

- A reviewer can run `npm install && npm run dev` and see the homepage collection grid.
- A reviewer can run `npm run build` with no errors.
- Mobile viewport (~375px) shows a readable single-column archive; desktop shows the orientation-aware grid.
