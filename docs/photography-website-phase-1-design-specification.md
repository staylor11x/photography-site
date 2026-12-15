# Photography Website — Phase 1 Design Specification

**Status:** Phase 1 — visual direction agreed  
**Date:** 15 December 2026

## 1. Project intent

A quiet, personal home for selected photography: closer to a small collection of online exhibitions than a conventional photographer portfolio or social platform.

The site should feel distinct from the main personal website. It has its own visual identity and should remain deliberately simple for both visitors and the person maintaining it.

Guiding principles:
- Photography is the focus; the interface should recede.
- Editorial, calm and minimal rather than commercial or promotional.
- Generous breathing room and restrained typography.
- The photographer controls the presentation; visitors are not given unnecessary layout options.
- Keep publishing straightforward and avoid features that create ongoing maintenance.

## 2. Visual direction

### Colour palette

| Purpose | Colour | Hex |
|---|---|---|
| Main page background | Warm off-white | `#F3F1EB` |
| Image / light surface | White | `#FFFFFF` |
| Primary text | Charcoal | `#292929` |
| Secondary text | Mid grey | `#858585` |
| Subtle surface / divider | Soft grey | `#E5E3DD` |
| Dark collection background | Near black | `#171717` |

Avoid decorative borders, prominent shadows, gradients and unnecessary UI decoration. Individual collections may introduce a different background treatment where it supports the work.

### Typography

**Agreed direction: mixed typography.**
- Use a clean sans-serif for navigation, labels, collection metadata and general interface text.
- Use an occasional restrained serif for collection introductions or selected headings.
- Serif should be an editorial accent, not a second competing design system.
- Keep type sizes modest and hierarchy clear.

A neutral sans-serif such as Inter alongside a restrained serif face is a suitable starting point. The exact font choice can be settled during implementation.

### Whitespace

**Very generous.** Give photographs room to breathe. Prefer larger margins and gaps over dense grids or tightly packed galleries.

## 3. Homepage / collection index

The homepage is a simple archive of photographic collections. Each collection is represented by:
- One carefully selected cover photograph.
- The collection title.
- The year (or date, where appropriate).

Do not add descriptions, camera information, location labels or other metadata to the homepage by default. The cover image should do most of the talking.

### Orientation-aware grid

The grid should respond to the kind of photography being presented:
- **Landscape-led collections:** two columns, allowing each image more horizontal space.
- **Portrait-led collections:** three columns, creating a more natural rhythm for taller images.

Choose the grid treatment based on the collection's overall photographic character, rather than force every collection into one fixed grid. Keep the rule predictable and editorial; do not introduce complicated automatic masonry behaviour.

On smaller screens, reduce the number of columns as needed for comfortable image sizes. Mobile should prioritise one column.

### Collection covers

- Choose a dedicated cover image for each collection.
- Use a consistent crop within a given grid treatment so the archive feels composed.
- The cover crop does not dictate how photographs appear inside the collection.
- Avoid text overlays on photographs.

## 4. Header and navigation

Keep the header extremely small and unobtrusive.
- Use a minimal **ST monogram** as the identity mark.
- Avoid a large wordmark or conventional navigation bar.
- The header should not be sticky or fixed while scrolling; it should move out of view naturally, preserving screen space for photography.
- Navigation should be limited to what is genuinely needed, such as returning to the collection index.

The monogram is a quiet point of identity, not a prominent logo treatment.

## 5. Collection pages

Each collection should feel like a small, considered photographic exhibition.

A collection page may contain:
1. Collection title.
2. Year or date.
3. An optional short introduction.
4. The photographs, presented in an editorial vertical flow.

### Image presentation

- Preserve each photograph's natural aspect ratio.
- Use a deliberate mix of image widths where it improves the rhythm of the page.
- Give images generous vertical spacing.
- Avoid turning the page into a uniform tiled gallery.
- Captions are optional and should only appear when they add something meaningful.

The photographer can make simple presentation decisions when publishing a collection. Visitors should not need controls to change the layout.

### Collection-specific atmosphere

A collection may use a different background and foreground colour when that supports the photographs—for example, a black-and-white series could use a dark background with light text.

Keep this flexible but restrained. The site should have one underlying editorial layout, not a collection of unrelated templates.

At the end of a collection, provide understated navigation to the previous/next collection and a way back to the archive.

## 6. Responsive behaviour

The experience is primarily designed for desktop, while remaining comfortable on tablets and phones.
- **Large desktop:** generous outer margins and the orientation-aware two- or three-column archive grid.
- **Tablet:** reduce columns and spacing where necessary.
- **Mobile:** a simple single-column archive; collection images remain full-width or use carefully chosen narrower treatments where appropriate.
- Avoid horizontal scrolling and controls that require precise pointer interaction.

Responsive behaviour should preserve the calm, spacious feel rather than simply shrink the desktop layout.

## 7. Simplicity: deliberate exclusions

The initial site will not include:
- Visitor-selectable layouts or themes.
- Search, filters or tags.
- Likes, comments, accounts or social features.
- A slideshow or complex lightbox by default.
- Camera settings or extensive image metadata by default.
- A CMS, database or administration dashboard.
- Unnecessary animation or interaction.

These can be reconsidered only if a real need emerges. The default is to leave them out.

## 8. Content and publishing principles

The site is a curated selection, not a mirror of the personal photo archive.
- Only photographs deliberately exported for publication enter the website repository or publishing pipeline.
- The website is entirely separate from personal archive storage, DAS devices, RAW files and long-term Glacier backups.
- Publishing should remain Git-based: add or update a collection's YAML content, add its prepared images, and commit the changes.
- Keep collection content structured and straightforward to validate.

A collection's configuration should support, at minimum:
- A unique slug.
- Title and year/date.
- Optional introduction.
- Cover image.
- Optional theme colours.
- An ordered list of images.
- Simple photographer-controlled image presentation choices, where needed.

## 9. Agreed technical direction (for the next phase)

The visual design will be implemented as a lightweight static site.

Current working direction:
- Astro for the site.
- YAML for collection content.
- Git-based publishing and automated builds.
- Static hosting, with Firebase Hosting a candidate pending a check of the existing Google Cloud project and its shared quotas.
- Responsive image variants generated before publishing.
- Strip EXIF/GPS metadata from public images.
- Lazy-load images below the fold and prioritise visible cover images.
- Add `noindex` so the site is not intended to appear in search engine results. This is not access control: anyone with a public URL may still view the site.

The photography site should have its own repository and deployment configuration. It may initially share the existing Google Cloud project if practical, but hosting quotas and billing boundaries should be checked before deployment.

## 10. Phase 1 decisions summary

| Area | Decision |
|---|---|
| Overall style | Minimal, editorial, personal |
| Palette | Off-white, white, charcoal and greys; optional dark collection theme |
| Typography | Mixed: sans-serif interface with occasional serif headings / introductions |
| Identity | Minimal ST monogram |
| Header behaviour | Compact and non-sticky; scrolls out of view |
| Whitespace | Very generous |
| Homepage | Collection covers with title and year |
| Grid | Two columns for landscape-led collections; three for portrait-led collections; one on mobile |
| Collection view | Editorial vertical flow with natural image ratios |
| Per-collection styling | Simple theme colours and restrained presentation choices |
| Visitor controls | Keep to a minimum |
| Publishing | Git-based, YAML configuration |
| Personal archive | Completely separate from the website |

---

**Phase 1 is agreed.** The next step is to translate this direction into the initial Astro page structure, content schema and responsive styling, keeping the implementation faithful to the decisions above.
