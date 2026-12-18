# photography-site

Personal photography website for curated collections.

## Status

Phase 2 technical foundation is complete. The Astro site, homepage collection index, collection pages, content validation, responsive image pipeline, and GCS deployment workflow are implemented. The site builds for the `/photography/` path on the existing personal-site domain. Phase 3 is adding the first real collection through the local publishing workflow; see `docs/curating-a-collection.md`. The first live deployment and its separate WIF access setup are documented in `docs/deployment.md`.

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
- `scripts/process_images.py` — local image derivative, manifest, and starter collection YAML generator.
- `publishing/` — local, Git-ignored source exports used as image-processing input.
- `public/images/` — website-ready image assets and collection manifests.
- `firebase.json` and `.firebaserc` — legacy Firebase Hosting placeholders retained for a future Firebase Storage evaluation; not used by the active GCS deployment.
- `docs/` — design specifications, deployment setup, and repository templates.
- `.github/` — agent definitions, instructions, and CI workflows.

## Collections

Each collection is defined by one YAML file in `content/collections/`. Collection pages are generated at `/photography/collections/<slug>/`. The homepage presents the `abstract` and `travel` themes; theme pages list the collections assigned to that theme at `/photography/<theme>/`.

Required fields:

- `schemaVersion` — currently `1`.
- `title`
- `slug` — lowercase letters, numbers, and hyphens.
- `year`
- `theme` — `abstract` or `travel`.
- `cover`
- `layout` — `standard`, `wide`, `portrait`, `dark`, or `grid`.
- `images` — one or more entries with a `file` and optional `caption`.

Optional fields:

- `description`
- `orientation` — `landscape` or `portrait`; defaults to `landscape`.
- `columns` — desktop column count for the `grid` layout: `1`, `2`, `3`, or `4`; defaults to `3`.
- `featured` — marks the collection whose cover represents its theme on the homepage; use one per theme.
- `order` — controls list position within its theme; lower numbers appear first. Collections without an `order` follow numbered collections, then fall back to newest year and title.
- `colors.background` and `colors.foreground` — 3-, 6-, or 8-digit hex colours.

Cover and image `file` values reference keys in the collection's image manifest, such as `01.jpg`. See `content/collection.example.yaml` for an annotated example with every available option.

Layout presets control the collection page: `standard` uses the default single column, `wide` allows a wider single column, `portrait` uses a narrower single column, `grid` uses the configured desktop column count (`columns`, 1–4) in a flowing masonry layout, collapsing to at most two columns on tablets and one on mobile, and `dark` keeps the standard width with a dark theme. Portrait images in one- or two-column grids are capped in height so more of the frame fits on screen.

Theme colours default to the Phase 1 off-white palette. The `dark` layout defaults to a dark background with light text. An explicit collection theme overrides those defaults.

Build-time validation checks the YAML schema, required fields, duplicate slugs, layout values, colour values, image manifests, and cover/image variant references.

Collections use processed responsive derivatives stored under `public/images/<slug>/`.

## Image processing

Requires Python 3.11+ and Pillow 10.1.0. Install the documented dependency with:

```bash
python -m pip install -r scripts/requirements.txt
```

Run the processor with an input folder and collection slug:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning --theme travel
```

Input images are read from the given folder:

```text
publishing/coastal-morning/
  01.jpg
  02.jpg
```

The script also generates a starter `content/collections/<slug>.yaml` with all source images in filename order, the first image as cover, and the current year. Edit the generated title, year, layout, description, and captions as needed. Existing YAML is left unchanged unless `--overwrite-yaml` is passed.

Useful options include `--title`, `--year`, `--theme`, `--layout`, `--columns`, `--orientation`, `--description`, `--cover`, and `--no-yaml`.

The script writes WebP and JPEG derivatives with long edges of 600, 1600, and 2400 pixels, preserving aspect ratio without cropping. It strips EXIF/GPS and other source metadata, and writes a manifest consumed by the site:

```text
public/images/coastal-morning/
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

The site builds to `dist/` for the `/photography/` path and deploys to the `photography/` prefix of the existing GCS bucket `www.scott-taylor11.com` through GitHub Actions. The workflow validates and builds on pull requests and `main` pushes. Production sync is opt-in via `GCS_DEPLOY_ENABLED`, uses keyless Workload Identity Federation, syncs only to `gs://www.scott-taylor11.com/photography/`, and supports a dry-run workflow dispatch before the first live deploy.

See `docs/deployment.md` for WIF expectations, repository variables, prefix-only dry-run and production commands, cache headers, Cloudflare/DNS assumptions, rollback, and troubleshooting.

Images remain static assets under `/photography/images/` for the initial version. See [Image storage evaluation](docs/image-storage-evaluation.md) for the evaluation of Cloudflare R2 as the preferred future image host (compared with Firebase Storage and a dedicated GCS bucket); the legacy Firebase Hosting files are not used by the active workflow.

## Notes

- Photography is the focus; keep the interface minimal and editorial.
- Publishing remains Git-based: prepared images plus a YAML file.
- This site is independent from the main personal site and personal photo archive.
