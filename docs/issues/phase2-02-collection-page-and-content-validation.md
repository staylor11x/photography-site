# Build collection page template and content validation

## Context

After the homepage scaffold exists, Phase 2 needs a real collection page and build-time content validation. This issue adds the standard editorial collection template, theme handling, and YAML/schema checks so sample collections are navigable and invalid content fails before deployment.

**Phase:** Phase 2 — Technical foundation
**Agents:** Implementer, Documentation

---

## Acceptance criteria

1. A collection route exists (e.g. `/collections/<slug>/`) and is generated from `content/collections/*.yaml`.
2. Clicking a homepage collection card opens the corresponding collection page.
3. Collection pages render: title, year/date, optional description, and an editorial vertical sequence of images with optional captions.
4. The standard layout (`layout: standard`) is supported; collection theme values (`theme.background`, `theme.foreground`) are applied with sensible defaults matching the Phase 1 palette.
5. Build-time validation fails with clear errors for: invalid YAML, missing required fields (`schemaVersion`, `title`, `slug`, `year`, `cover`, `layout`, `images`), duplicate slugs, missing cover/image file references, unsupported layout values, and invalid colour values.
6. Sample collections include at least one example with a caption and one themed/defaulted example to prove template behavior.
7. `npm run build` passes for valid sample content and fails for an intentionally invalid test case documented in the issue/PR notes (test case not committed).
8. - [ ] All documentation affected by this change has been identified and updated

---

## Files likely affected

```
src/pages/collections/[slug].astro (or equivalent Astro route)
src/layouts/CollectionLayout.astro
src/components/Image.astro
src/components/CollectionCard.astro
src/lib/collections.ts (or equivalent content loader/validator)
src/content.config.ts (if Astro content collections are used)
content/collections/*.yaml
src/styles/global.css
README.md
package.json
```

## Files to not touch

```
docs/photography-website-design-specification.md
docs/photography-website-phase-1-design-specification.md
public/images/** (except adding/fixing sample references needed for validation)
```

---

## Constraints

- Keep the collection experience editorial and vertical; no masonry, lightbox, zoom, slideshow, or EXIF UI.
- Do not add new dependencies unless clearly justified in the PR/summary (prefer Astro/Zod/built-in tooling).
- Preserve Phase 1 visual direction and homepage behavior from Issue 01.
- Do not implement Firebase/deploy workflow in this issue.

---

## Definition of done

- A reviewer can open a sample collection from the homepage and scroll a readable editorial sequence on desktop and mobile.
- A reviewer can confirm theme/default styling is applied.
- A reviewer can see `npm run build` fail when a referenced image or required field is missing.
