# Photography Website — Design & Technical Specification

**Project:** Scott Taylor Photography  
**Status:** Initial design specification  
**Date:** 15 December 2026  
**Version:** 0.1

---

## 1. Project vision

A personal photography archive and exhibition space, independent from the main personal/business website.

The site should feel like walking into a different room: a quiet, carefully considered space where the photographs are the experience.

It should be:

- **Personal:** a space for photographic projects, travel collections and experiments.
- **Minimal:** restrained typography, generous whitespace and very little interface.
- **Editorial:** collections are presented as curated sequences, not social-media posts.
- **Flexible for the photographer:** each collection can have a distinct visual treatment.
- **Simple for visitors:** people browse the archive, open a collection and scroll through it.
- **Simple to maintain:** publishing should involve preparing images, editing a YAML file and committing changes.

### Guiding principles

1. **The photographs come first.** Interface elements should not compete for attention.
2. **Minimalism over functionality.** Do not add features merely because they are possible.
3. **Editorial over interactive.** The photographer controls the sequence and presentation; visitors do not need to configure their viewing experience.
4. **Simple publishing.** Avoid a CMS, database, user accounts or bespoke backend unless a real need emerges.
5. **Independent systems.** The photography site must not depend on, read from or integrate with the personal photo archive or its backup system.

---

## 2. Relationship with the main website

The photography site is a separate application with its own identity.

| Area | Main personal website | Photography website |
|---|---|---|
| Purpose | Professional identity and personal projects | Photography archive and exhibitions |
| Repository | Existing personal-site repository | Separate photography repository |
| Frontend | Existing stack | Astro |
| Visual identity | Retro / cyberpunk | Minimal, editorial |
| Content model | Existing arrangements | YAML collections |
| Deployment | Independent | Independent |
| Image source | Existing arrangements | Explicitly prepared website exports |

The sites may share a Google Cloud / Firebase project to reduce administration and make use of applicable project-level free quotas. Sharing a cloud project does **not** mean sharing application code, repositories, image sources or deployment workflows.

The photography system must not connect to the personal DAS, RAW files, local photo library, Glacier backups or any other personal archive.

### URL

Preferred eventual URL: `scott-taylor11.com/photography`

Alternative: `photography.scott-taylor11.com`

The URL can be decided during deployment planning. A separate subdomain may be simpler to host independently; a path requires routing/proxy configuration if the main site and photography site are deployed separately.

---

## 3. Visual design

### Overall direction

A very simple, clean, gallery-like aesthetic:

- Warm off-white, white, light grey, charcoal and dark grey.
- Restrained sans-serif typography.
- Generous whitespace.
- No decorative cards, shadows, borders or visual clutter by default.
- Photography should dominate the available space.
- Consistent underlying design language, with limited per-collection customisation.

The site should feel closer to an independent photography journal or exhibition catalogue than a commercial photographer portfolio.

### Homepage

The chosen direction is a minimalist editorial grid.

**Proposed structure:**

- Small, understated header: `SCOTT TAYLOR` and `PHOTOGRAPHY`.
- A simple grid of collection cover photographs.
- Three columns on a typical desktop display, adapting to narrower screens.
- Each collection shows one cover image, its title and year.
- No lengthy descriptions, camera details, location metadata or category controls on the homepage.
- Minimal footer, if one is needed at all.

The homepage should be calm and easy to scan. The grid is the navigation.

### Individual collection pages

Collections use an editorial, vertically flowing presentation. The default visitor experience is simply to open a collection and scroll.

The photographer may choose a small number of presentation presets in the collection YAML. These are authoring decisions, not controls exposed to visitors.

Initial presets:

| Preset | Presentation |
|---|---|
| `standard` | Centred images with generous whitespace |
| `wide` | Landscape photographs use more of the available screen width |
| `portrait` | Portrait images use a restrained width with whitespace around them |
| `dark` | Dark background with light typography, retaining the editorial structure |

A collection may also override its background and foreground colours. Keep the number of supported options deliberately small.

### Visitor interaction

Keep interaction intentionally uncomplicated:

- Open a collection from its cover.
- Scroll through the photographs in their curated order.
- Return to the archive.
- Use ordinary browser navigation.

Potentially useful, low-complexity enhancements:

- Subtle hover treatment on collection covers.
- Optional full-size image opening when an image is clicked, if it can be implemented without introducing a complicated viewer.
- Keyboard accessibility and clear focus states.

Do **not** build a large set of visitor-facing viewing modes, filters, slideshows, filmstrips, comments, likes, accounts or social features in the initial version.

### Editorial content

A collection may optionally include:

- Title.
- Year.
- Short introduction.
- Individual image captions.

Keep metadata out of the way unless it adds meaning. The photographs should be able to stand alone.

---

## 4. Technical architecture

### Recommended stack

| Concern | Initial choice | Reason |
|---|---|---|
| Frontend | Astro | Lightweight, content-oriented static site generation |
| Content | YAML | Readable, easy to edit and version in Git |
| Validation | Build-time schema validation | Catch missing fields and broken image references before deployment |
| Version control | GitHub | Independent source history and workflow |
| Hosting | Firebase Hosting (subject to current project/quota review) | Static hosting, CDN, custom-domain support and SSL |
| Image assets | Initially deploy as static assets with the site, or use a dedicated bucket if scale requires it | Simplest initial deployment; keeps published exports separate from personal archives |
| Image preparation | Small local Python script | Repeatable resizing, format conversion and metadata stripping |
| Deployment | GitHub Actions / Firebase CLI | Deploy on a successful commit to the main branch |

No database, runtime API, user authentication, CMS or always-on server is required for the initial site.

### Architecture overview

```text
Separate GitHub repository
        |
        | push / pull request
        v
GitHub Actions
        |
        | validate YAML and image references
        | build Astro site
        v
Static site output
        |
        | Firebase Hosting deploy
        v
Firebase Hosting CDN
        |
        +---- HTML / CSS / small JS
        |
        +---- published, optimised image assets
```

The source repository contains the application and collection metadata. Published image exports are deliberately prepared for the website and are not linked to the personal archive.

### Repository structure

Illustrative starting structure:

```text
photography-website/
├── src/
│   ├── components/
│   │   ├── Header.astro
│   │   ├── CollectionCard.astro
│   │   └── Image.astro
│   ├── layouts/
│   │   ├── BaseLayout.astro
│   │   └── CollectionLayout.astro
│   ├── pages/
│   │   ├── index.astro
│   │   └── collections/
│   └── styles/
│       └── global.css
├── content/
│   └── collections/
│       ├── indonesia.yaml
│       ├── milan.yaml
│       └── glasgow.yaml
├── public/
│   ├── images/
│   │   ├── indonesia/
│   │   ├── milan/
│   │   └── glasgow/
│   └── favicon.svg
├── scripts/
│   └── process_images.py
├── .github/
│   └── workflows/
├── astro.config.mjs
├── package.json
└── README.md
```

This is a starting point, not a requirement to preserve every directory. If image assets move to a dedicated storage bucket later, the repository structure can be adjusted without changing the content model.

---

## 5. YAML content model

Each collection has one YAML file in `content/collections/`. Each theme has one YAML file in `content/themes/`.

Collection example:

```yaml
schemaVersion: 1

title: Indonesia
slug: indonesia
year: 2026

description: >
  A collection of photographs from travelling
  through Indonesia.

cover: 001.webp

colors:
  background: "#F3F1EB"
  foreground: "#292929"

layout: standard

images:
  - file: 001.webp
  - file: 002.webp
  - file: 003.webp
    caption: "Optional caption."
```

Theme example:

```yaml
schemaVersion: 1
title: Travel
order: 2
featured: indonesia
collections:
  - indonesia
  - jakarta
```

### Content model principles

- Use sensible defaults; most collections should need very little configuration.
- Keep the schema small and readable.
- Image order in the YAML file is the display order.
- Captions and descriptions are optional.
- A collection chooses its own layout preset and may optionally override its colours.
- Themes own homepage order, collection order, and the featured collection cover; a collection may belong to multiple themes.
- Do not add per-image configuration unless a real presentation requirement appears.
- Validate the YAML at build time.
- Check that the cover and every referenced image exist.
- Version the schema so future changes can be handled deliberately.

The site should derive collection pages and homepage entries from the YAML files rather than hardcoding collections into page components.

---

## 6. Image handling and storage

### Strict separation from personal archives

The photography website is a publishing destination, not an archive or backup system.

- No automated import from the DAS or personal photo folders.
- No access to RAW files.
- No access to Glacier backups.
- No shared archive credentials or storage mounts.
- Only deliberately selected, processed exports are published.
- The website must remain usable if the personal archive system is offline or removed.

### Image layers

| Layer | Purpose | Location |
|---|---|---|
| Original photographs | Long-term preservation | Personal archive — outside this project |
| Website-ready exports | Source for publishing | A deliberately prepared publishing folder |
| Optimised web assets | Public delivery | Website deployment / dedicated web storage |

The website must never expose RAW files or rely on the personal archive for image delivery.

### Initial image sizes

Generate responsive variants while preserving the original aspect ratio:

| Variant | Maximum dimension | Intended use |
|---|---:|---|
| Thumbnail | 600px | Homepage collection covers |
| Standard | 1600px | Normal collection viewing |
| Large | 2400px | Larger desktop displays |

These are initial targets, not rigid requirements. The browser should select an appropriate asset using `srcset` and `sizes`.

### Formats and processing

- Generate modern WebP or AVIF assets, with JPEG fallback where appropriate.
- Preserve aspect ratios; do not automatically crop photographs.
- Use sensible quality settings and inspect output visually.
- Strip EXIF metadata from public derivatives, especially GPS coordinates.
- Avoid exposing camera serial numbers or other unnecessary metadata.
- Do not upload original RAW files or full-resolution master exports.

### Loading and performance

- Lazy-load images below the initial viewport.
- Eagerly load the homepage's main visible cover images where appropriate.
- Set image width and height / aspect ratio to prevent layout shifts.
- Use responsive image sources.
- Apply long-lived caching to versioned or fingerprinted image assets.
- Avoid unnecessary JavaScript and animation.

### Storage decision

For the first version, the simplest option is to deploy the optimised public image files as static assets with the Astro site on Firebase Hosting. This avoids introducing a second storage and delivery system prematurely.

If the image collection or traffic grows, move the image assets to a dedicated Cloud Storage bucket or another suitable object store. That bucket would contain only website-ready exports and would remain entirely separate from personal archives.

---

## 7. Publishing workflow

Publishing should be repeatable and low effort.

1. Select photographs for a new collection.
2. Export them into a dedicated publishing folder.
3. Run the image-processing script.
4. Review the processed images and confirm metadata has been stripped.
5. Add the resulting web assets to the website publishing area.
6. Create a YAML collection file.
7. Preview locally.
8. Commit and push to GitHub.
9. CI validates the YAML and referenced files, builds the Astro site and deploys it.
10. The collection appears on the homepage.

No CMS or admin interface is planned.

### Build validation

The deployment workflow should fail if:

- YAML is invalid.
- Required fields are missing.
- A slug is duplicated.
- The cover image does not exist.
- A referenced image does not exist.
- An unsupported layout is specified.
- A colour value is invalid.

A pull request preview is useful if it can be enabled without significant extra complexity.

---

## 8. Hosting, Google Cloud and cost considerations

### Repository and cloud-project separation

Recommended arrangement:

- **Two Git repositories:** one for the main site and one for photography.
- **One Google Cloud / Firebase project initially:** reuse the existing project where practical.
- **Independent deployments:** separate build and deploy workflows.
- **Separate assets:** photography exports are not stored in or fetched from the personal archive.
- **Separate permissions where practical:** the photography deployment identity should have only the access it needs.

A separate repository provides source-code and deployment independence. A separate cloud project is not inherently required for that.

### Firebase Hosting as the initial hosting candidate

Firebase Hosting is a strong candidate for this static Astro site. It provides a global CDN, custom-domain support and SSL. Its published no-cost allowance is currently up to 10 GB of Hosting storage and 360 MB/day of data transfer. These quotas are shared at the Firebase project level across Hosting sites/channels, rather than being separate allowances for each site.

This means the existing personal site may already consume some of the available allowance. Check its current hosting setup and usage before committing to this approach.

On the no-cost Spark plan, exceeding a Hosting quota can cause the relevant service to be disabled until the quota resets; on Blaze, additional usage is billed. Set budget alerts and monitor usage if the project uses a billing-enabled plan.

### Important distinction: Cloud Storage versus Firebase Hosting

A separate Cloud Storage bucket is not automatically the cheapest option. Cloud Storage's Always Free allowance is limited to 5 GB-months of Standard storage in selected US regions, and its free network-transfer allowance is region-specific. Serving a UK-facing photography site from a US bucket may not fit the intended cost profile.

Avoid adding Cloud CDN or an external load balancer without first checking the cost: Google's Cloud Storage static-site HTTPS pattern can require a billable load balancer.

For the initial low-traffic version, deploying static image assets through Firebase Hosting is simpler. Revisit a dedicated image bucket only when there is a clear need.

### Cost controls

- Check current project-level Hosting usage before deployment.
- Keep images appropriately compressed and responsive.
- Avoid downloading images that are not visible.
- Set billing budget alerts where billing is enabled.
- Monitor Hosting storage and data transfer.
- Reassess the hosting approach if traffic or image volume grows.

The free tier is a usage allowance, not a guarantee that the entire project will always cost nothing.

---

## 9. Privacy and indexing

- Add `noindex` directives to pages to request that search engines do not include them in results.
- Do not publish GPS coordinates or unnecessary EXIF metadata.
- Do not add analytics by default.
- Do not add social sharing, comments, likes or visitor accounts.
- Treat the site as public: `noindex` is not access control, and anyone with a URL can still view a collection.

If private or password-protected collections are ever required, treat that as a separate feature with real access control rather than relying on obscure URLs.

---

## 10. Accessibility and responsive behaviour

Desktop is the primary design target, but the site must work well on mobile and tablet.

- Responsive grid: three columns on larger screens, fewer on smaller screens.
- Images scale naturally without distortion.
- Readable typography and sufficient colour contrast.
- Keyboard-accessible links and controls.
- Visible focus states.
- Descriptive alt text where it helps explain image content; decorative images should not create unnecessary screen-reader noise.
- Respect reduced-motion preferences.
- Avoid hover-only interactions.

Mobile presentation should be thoughtfully adapted, not treated as an afterthought.

---

## 11. Explicit non-goals

The initial version will not include:

- User accounts or authentication.
- Likes, comments, followers or social feeds.
- A CMS or browser-based admin panel.
- A database or custom backend API.
- Visitor-selectable gallery modes.
- Complex slideshows, filmstrips or image-navigation controls.
- Automated ingestion from personal photo archives.
- RAW or master-file hosting.
- Public GPS or EXIF metadata.
- Analytics unless a clear need emerges.

These can be reconsidered only when there is a concrete reason.

---

## 12. Delivery plan

### Phase 1 — Visual specification

- Finalise typography, colour palette and spacing.
- Define desktop homepage grid.
- Define the standard editorial collection layout.
- Define the small set of collection presentation presets.
- Review responsive behaviour.

**Deliverable:** agreed visual design specification.

### Phase 2 — Technical foundation

- Create the separate Git repository.
- Scaffold the Astro application.
- Implement and validate the YAML schema.
- Build homepage collection grid.
- Build collection page template and theme handling.
- Add responsive image handling and metadata stripping.
- Configure Firebase Hosting and independent deployment.
- Add build validation and a preview workflow if practical.

**Deliverable:** functioning photography website with sample collections.

### Phase 3 — First real collection

- Prepare a small selection of real photographs.
- Test the image-processing pipeline.
- Create the first real YAML collection.
- Refine spacing, image sizing and editorial rhythm.
- Test desktop, tablet and mobile.
- Deploy and check costs/usage.

**Deliverable:** first published collection.

---

## 13. Decisions summary

| Topic | Decision |
|---|---|
| Purpose | Personal photography archive / exhibition space |
| Relationship to main site | Independent experience |
| Repository | Separate Git repository |
| Google Cloud | Reuse existing project initially, subject to quota and permissions review |
| Frontend | Astro |
| Content format | YAML |
| Rendering | Static site generation |
| Homepage | Minimal editorial grid with one cover per collection |
| Collection experience | Editorial vertical flow |
| Collection customisation | Small set of author-controlled presets and optional colours |
| Publishing | Git-based |
| Hosting candidate | Firebase Hosting |
| Image storage | Website-only exports; static hosting initially |
| Image processing | Local Python script |
| Public metadata | GPS/EXIF stripped |
| Search indexing | `noindex` |
| Visitor features | Deliberately minimal |
| Personal archive integration | None |

---

## 14. Reference documentation

Check current limits and pricing before deployment, as cloud quotas and product terms can change.

- [Astro documentation](https://docs.astro.build/)
- [Firebase Hosting overview](https://firebase.google.com/docs/hosting)
- [Firebase Hosting quotas and pricing](https://firebase.google.com/docs/hosting/usage-quotas-pricing)
- [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Google Cloud Storage pricing](https://cloud.google.com/storage/pricing)
- [Google Cloud static website hosting documentation](https://cloud.google.com/storage/docs/hosting-static-website)

