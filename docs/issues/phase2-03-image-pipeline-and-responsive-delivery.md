# Add image processing pipeline and responsive image delivery

## Context

Phase 2 requires responsive image handling and metadata stripping. This issue adds a small local Python image-processing script for website-ready derivatives and updates the site to render responsive images with stable layout. Sample images are acceptable; no real archive images or external archive integration is allowed.

**Phase:** Phase 2 — Technical foundation
**Agents:** Implementer, Documentation

---

## Acceptance criteria

1. A Python script exists at `scripts/process_images.py` that accepts an input folder and output/collection name and generates web-ready derivatives.
2. The script produces max-dimension variants (long edge): thumbnail `600`, standard `1600`, large `2400` (or smaller when source is smaller), preserving aspect ratio and without cropping.
3. The script strips metadata from outputs (including GPS/EXIF) and writes modern web formats (WebP or AVIF) plus JPEG fallback where appropriate.
4. Script usage is documented (required Python version/dependencies, example command, expected input/output folder structure).
5. Site image rendering uses responsive delivery (`srcset`/`sizes` or Astro image optimization configured for static output) with width/height or aspect-ratio data to prevent layout shift.
6. Below-the-fold collection images are lazy-loaded; primary above-the-fold imagery remains readily visible.
7. Sample processed outputs are used by sample collections and render correctly on homepage and collection pages.
8. - [ ] All documentation affected by this change has been identified and updated

---

## Files likely affected

```
scripts/process_images.py
scripts/requirements.txt (or equivalent dependency notes)
src/components/Image.astro
src/components/CollectionCard.astro
src/pages/index.astro
src/pages/collections/[slug].astro
src/styles/global.css
public/images/** (sample source/derived assets as needed)
content/collections/*.yaml (only if filenames/paths change)
README.md
package.json
```

## Files to not touch

```
docs/photography-website-design-specification.md
docs/photography-website-phase-1-design-specification.md
.github/workflows/** (handled in deployment issue)
firebase.json
```

---

## Constraints

- Do not read from or reference personal archives, DAS paths, RAW files, or backup systems.
- Do not commit original RAW/full-resolution masters; only small sample/source exports needed for the demo are allowed.
- Keep processing local and simple (Python stdlib + one image library is acceptable; justify choice).
- Do not add client-side image galleries/carousels.
- Preserve editorial presentation and existing routes.

---

## Definition of done

- A reviewer can run the documented Python command against a sample input folder and see generated 600/1600/2400 derivatives with metadata stripped.
- A reviewer can run `npm run build` and `npm run dev` successfully.
- A reviewer can inspect rendered images and confirm responsive source selection (`srcset`/sizes) and no obvious layout shift on load.
