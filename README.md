# photography-site

Personal photography website for curated collections.

## Status

Phase 2 technical foundation is complete. The Astro site, homepage collection index, collection pages, content validation, responsive sample images, Firebase Hosting configuration, and GitHub Actions deployment workflow are implemented. Phase 3 is adding the first real collection through the local publishing workflow; see `docs/curating-a-collection.md`. Actual Firebase connection and first deployment require the manual setup steps in `docs/deployment.md`.

## Development

Requires Node.js 22.23.4 or newer.

```bash
npm install
npm run dev
npm run build
npm run preview
```

The site is served under the `/photography/` base path in development, preview, and production. Open `http://localhost:4321/photography/` (or the URL printed by Astro if it uses a different port).

## Repository structure

- `src/` — Astro layouts, components, pages, and styles.
- `content/collections/` — collection metadata in YAML.
- `sample-images/` — small placeholder source images used for the demo.
- `scripts/process_images.py` — local image derivative, manifest, and starter collection YAML generator.
- `publishing/` — local, Git-ignored source exports used as image-processing input.
- `public/images/` — website-ready image assets and collection manifests.
- `firebase.json` — Firebase Hosting configuration for the `dist/` output.
- `.firebaserc` — safe placeholder for local Firebase project selection.
- `docs/` — design specifications, deployment setup, and repository templates.
- `.github/` — agent definitions, instructions, and CI workflows.

## Collections

Each collection is defined by one YAML file in `content/collections/`. Collection pages are generated at `/photography/collections/<slug>/`.

Required fields:

- `schemaVersion` — currently `1`.
- `title`
- `slug` — lowercase letters, numbers, and hyphens.
- `year`
- `cover`
- `layout` — `standard`, `wide`, `portrait`, `dark`, or `grid`.
- `images` — one or more entries with a `file` and optional `caption`.

Optional fields:

- `description`
- `orientation` — `landscape` or `portrait`; defaults to `landscape`.
- `columns` — desktop column count for the `grid` layout: `1`, `2`, `3`, or `4`; defaults to `3`.
- `theme.background` and `theme.foreground` — 3-, 6-, or 8-digit hex colours.

Cover and image `file` values reference keys in the collection's image manifest, such as `01.jpg`.

Layout presets control the collection page: `standard` uses the default single column, `wide` allows a wider single column, `portrait` uses a narrower single column, `grid` uses the configured desktop column count (`columns`, 1–4) in a flowing masonry layout, collapsing to at most two columns on tablets and one on mobile, and `dark` keeps the standard width with a dark theme. Portrait images in one- or two-column grids are capped in height so more of the frame fits on screen.

Theme colours default to the Phase 1 off-white palette. The `dark` layout defaults to a dark background with light text. An explicit collection theme overrides those defaults.

Build-time validation checks the YAML schema, required fields, duplicate slugs, layout values, colour values, image manifests, and cover/image variant references.

Sample collections use placeholder images processed into responsive derivatives.

## Image processing

Requires Python 3.11+ and Pillow 10.1.0. Install the documented dependency with:

```bash
python -m pip install -r scripts/requirements.txt
```

Run the processor with an input folder and collection slug:

```bash
python scripts/process_images.py sample-images/coastal-light coastal-light
```

Input images are read from the given folder:

```text
sample-images/coastal-light/
  01.jpg
  02.jpg
```

The script also generates a starter `content/collections/<slug>.yaml` with all source images in filename order, the first image as cover, and the current year. Edit the generated title, year, layout, description, and captions as needed. Existing YAML is left unchanged unless `--overwrite-yaml` is passed.

Useful options include `--title`, `--year`, `--layout`, `--columns`, `--orientation`, `--description`, `--cover`, and `--no-yaml`.

The script writes WebP and JPEG derivatives with long edges of 600, 1600, and 2400 pixels, preserving aspect ratio without cropping. It strips EXIF/GPS and other source metadata, and writes a manifest consumed by the site:

```text
public/images/coastal-light/
  01-600.webp
  01-600.jpg
  01-1600.webp
  01-1600.jpg
  01-2400.webp
  01-2400.jpg
  02-600.webp
  02-600.jpg
  02-1600.webp
  02-1600.jpg
  02-2400.webp
  02-2400.jpg
  manifest.json
```

The site renders `<picture>` elements with WebP and JPEG `srcset` candidates, `sizes` hints, and manifest width/height values to prevent layout shift. The first visible collection image is eager-loaded; lower images are lazy-loaded.

For the complete process from selecting photographs through local preview and Git, see `docs/curating-a-collection.md`.

## Deployment

The site builds to `dist/` and deploys to Firebase Hosting through GitHub Actions. The workflow validates content and builds on pull requests and `main` pushes, deploys `main` to the live channel when `FIREBASE_DEPLOY_ENABLED` is `true`, and deploys PR preview channels when `FIREBASE_PREVIEW_ENABLED` is `true`.

Required GitHub Actions secret: `FIREBASE_SERVICE_ACCOUNT`. Required variable: `FIREBASE_PROJECT_ID`. See `docs/deployment.md` for one-time Firebase setup, service account roles, preview channels, custom-domain notes, cost/quota checks, and manual deploy commands.

Images are deployed as static Firebase Hosting assets in this version. No Firebase Storage bucket or upload workflow is configured.

## Notes

- Photography is the focus; keep the interface minimal and editorial.
- Publishing remains Git-based: prepared images plus a YAML file.
- This site is independent from the main personal site and personal photo archive.
