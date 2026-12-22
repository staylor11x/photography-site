# photography-site

Personal photography website for curated collections.

## Status

Phase 2 technical foundation and the Cloudflare R2 image-hosting migration are implemented. The Astro site, homepage collection index, collection pages, offline manifest validation, fingerprinted image pipeline, R2 staging/publish tooling, and GCS static-site deployment workflow are in place. The site builds for the `/photography/` path on the existing personal-site domain. Phase 3 continues adding real collections through the local publishing workflow; see `docs/curating-a-collection.md`. Image hosting setup is documented in `docs/r2-setup.md`, and static-site deployment and its separate WIF access setup are documented in `docs/deployment.md`.

## Development

Requires Node.js 22.23.4 or newer.

```bash
npm install
npm run dev
npm run build
npm run preview
```

The site is served under the `/photography/` base path in development, preview, and production. Open `http://localhost:4321/photography/` (or the URL printed by Astro if it uses a different port). During `npm run dev`, Astro watches the content collections, themes, manifests, and `site.config.yaml`, so edits, additions, and removals refresh the preview without restarting.

## Repository structure

- `src/` — Astro layouts, components, pages, styles, and `src/content.config.ts` content collection definitions.
- `site.config.yaml` — site-level image base URL for R2-hosted variants.
- `content/collections/` — collection metadata in YAML.
- `content/themes/` — theme curation in one YAML file per theme.
- `content/manifests/` — committed fingerprinted image manifests.
- `scripts/process_images.py` — local image derivative, manifest, YAML generator, and optional R2 publish/audit tooling.
- `scripts/migrate_images.py` — one-off migration helper for existing derivatives.
- `publishing/` — local, Git-ignored source exports, staged derivatives under `processed/`, and local migration backups.
- `public/images/` — legacy committed image assets; ignored for new files after migration and removed from Git after upload verification and approval.
- `firebase.json` and `.firebaserc` — legacy Firebase Hosting placeholders; not used by the active GCS/R2 deployment.
- `docs/` — design specifications, deployment setup, R2 runbook, and repository templates.
- `.github/` — agent definitions, instructions, and CI workflows.

## Content model

Collection, theme, manifest, and site config files are loaded through Astro Content Collections (`src/content.config.ts`), with shared schemas in `src/lib/content-schemas.ts`. Each collection is defined by one YAML file in `content/collections/`, and collection pages are generated at `/photography/collections/<slug>/`.

## Themes

Themes are defined by YAML files in `content/themes/`, one file per theme; the filename is the theme slug and URL path. Each file sets a unique `order` for homepage theme cards and numbering, an optional `title` (otherwise derived from the slug, so `street-photography` becomes `Street Photography`), an optional `featured` collection cover, and an ordered list of collection slugs. A collection can appear in multiple theme files. Slugs use lowercase letters, numbers, and hyphens and cannot be `collections` or `images`. See `content/theme.example.yaml` for an annotated example.

```yaml
# content/themes/travel.yaml
schemaVersion: 1
title: Travel
order: 2
featured: venezia
collections:
  - venezia
  - milano
  - jakarta
```

## Collections

Required fields:

- `schemaVersion` — currently `1`.
- `title`
- `slug` — lowercase letters, numbers, and hyphens.
- `year`
- `cover`
- `layout` — `standard`, `wide`, `portrait`, `dark`, or `grid`.
- `images` — one or more entries with a `file` and optional `caption`, `size`, `fullRow`, and `center`.

Optional fields:

- `description`
- `orientation` — `landscape` or `portrait`; defaults to `landscape`.
- `columns` — desktop column count for the `grid` layout: `1`, `2`, `3`, or `4`; defaults to `3`.
- `colors.background` and `colors.foreground` — 3-, 6-, or 8-digit hex colours.
- `fullRow` — on an image entry, set `true` to make the photo occupy its own full-width row in `grid` layouts at every breakpoint. The image height is capped at the viewport height minus 12rem and centered if the cap narrows it. Defaults to `false`; ignored in single-column layouts.
- `center` — on an image entry, set `true` to give the photo its own row in `grid` layouts while keeping its normal grid-column width centered, including the portrait height cap. Defaults to `false`; ignored in single-column layouts.
- `size` — on an image entry, set `xs`, `s`, `m`, `l`, or `xl` to limit the photo to 25%, 40%, 60%, 80%, or 100% of its normal width. Defaults to 100%; ignored when `fullRow` is `true`.

Cover and image `file` values reference keys in the collection's image manifest, such as `01.jpg`. See `content/collection.example.yaml` for an annotated example with every available option.

Layout presets control the collection page: `standard` uses the default single column, `wide` allows a wider single column, `portrait` uses a narrower single column, `grid` uses the configured desktop column count (`columns`, 1–4) in a flowing masonry layout, collapsing to at most two columns on tablets and one on mobile, and `dark` keeps the standard width with a dark theme. Portrait images in one- or two-column grids are capped in height so more of the frame fits on screen. An image entry with `center: true` breaks out into its own row centered at normal column width, while `fullRow: true` enlarges it to full width with its height capped to fit a laptop screen. `size` shrinks a photo within its normal slot, which is useful for square or unusually tall images.

Theme colours default to the Phase 1 off-white palette. The `dark` layout defaults to a dark background with light text. An explicit collection theme overrides those defaults.

Build-time validation checks the collection and theme YAML schemas, required fields, duplicate slugs, layout values, colour values, theme ordering and featured rules, collection references (including duplicate collection entries and collections not assigned to any theme), `site.config.yaml`, and offline image manifests in `content/manifests/` including safe fingerprinted variant paths and cover/image references. It does not read image binaries or require R2 credentials.

Published image derivatives are hosted on Cloudflare R2 at `https://images.scott-taylor11.com/photography/images`; collection YAML keeps referencing stable manifest keys.

## Image processing

Requires Python 3.11+, Pillow 10.1.0, and PyYAML 6.0.2. Install the documented dependencies with:

```bash
python -m pip install -r scripts/requirements.txt
```

Run the processor with an input folder and collection slug:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning
```

This offline run stages derivatives and writes a manifest for validation; image binaries will not load until upload and verification, so do not commit the offline manifest. With `rclone` configured as described in [Cloudflare R2 setup](docs/r2-setup.md), use `--publish` to upload and verify first (or, for already-migrated staged collections, `python scripts/process_images.py --publish-staged`; add a slug to upload one):

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning --publish
```

Input images are read from the given folder:

```text
publishing/coastal-morning/
  01.jpg
  02.jpg
```

The script also generates a starter `content/collections/<slug>.yaml` with all source images in filename order, the first image as cover, and the current year. Theme membership is managed separately: add the new collection slug to the relevant `content/themes/<theme>.yaml` file(s). Edit the generated title, year, layout, description, and captions as needed. Existing YAML is left unchanged unless `--overwrite-yaml` is passed.

Useful options include `--title`, `--year`, `--layout`, `--columns`, `--orientation`, `--description`, `--cover`, `--no-yaml`, `--staging-dir`, `--manifest-dir`, and `--publish`. `--publish-staged` uploads and verifies existing `publishing/processed/` folders against their manifests without reprocessing. `--audit` compares all objects under the R2 image prefix with the manifests without modifying anything.

The script writes WebP and JPEG derivatives targeting long edges of 600, 1600, and 2400 pixels, preserving aspect ratio without cropping; smaller sources keep native dimensions and are not upscaled. It strips EXIF/GPS and other source metadata, creates a per-variant 12-hex-character SHA-256 fingerprint over dimensions plus WebP/JPEG bytes (each target gets its own hash; `<12-hex-hash>` below is a placeholder), and stages derivatives under ignored `publishing/processed/<slug>/`:

```text
publishing/processed/coastal-morning/
  01-<12-hex-hash>-600.webp
  01-<12-hex-hash>-600.jpg
  01-<12-hex-hash>-1600.webp
  01-<12-hex-hash>-1600.jpg
  01-<12-hex-hash>-2400.webp
  01-<12-hex-hash>-2400.jpg
  02-<12-hex-hash>-600.webp
  ...

content/manifests/coastal-morning.json
content/collections/coastal-morning.yaml
```

Manifest variant paths are relative to `image_base_url`, for example `coastal-morning/01-<hash>-600.webp`; the R2 key adds the shared `photography/images/` prefix. With `--publish`, staged derivatives are uploaded with `rclone copy` to `r2:photography-images/photography/images/<slug>/`. After the uploaded files pass a one-way checksum check, remote objects under that collection's prefix that are not in the staging folder are deleted, then an exact `rclone check` runs. The manifest is written to `content/manifests/` only if every step succeeds; cleanup never touches other collections. Offline runs remain usable without `rclone`; do not commit their offline manifest until the matching derivatives are uploaded and verified.

The site renders `<picture>` elements with WebP and JPEG `srcset` candidates, `sizes` hints, and manifest width/height values to prevent layout shift. The first visible collection image is eager-loaded; lower images are lazy-loaded.

For the complete process from selecting photographs through local preview and Git, see `docs/curating-a-collection.md`.

## Deployment

The site builds to `dist/` for the `/photography/` path and deploys to the `photography/` prefix of the existing GCS bucket `www.scott-taylor11.com` through GitHub Actions. The workflow validates and builds on pull requests and `main` pushes. Production sync is opt-in via `GCS_DEPLOY_ENABLED`, uses keyless Workload Identity Federation, syncs only to `gs://www.scott-taylor11.com/photography/`, and supports a dry-run workflow dispatch before the first live deploy.

Published image derivatives are stored separately in Cloudflare R2 and served at `https://images.scott-taylor11.com/photography/images/<slug>/<file>` through the custom domain; image binaries are not part of `dist/`. Manual R2 provisioning and local `rclone` setup are documented in [Cloudflare R2 setup](docs/r2-setup.md), and the architecture rationale is in [Image storage evaluation](docs/image-storage-evaluation.md). The deploy workflow no longer applies GCS cache metadata to `/photography/images/**`; R2 serves fingerprinted images with one-year immutable caching. See `docs/deployment.md` for WIF expectations, repository variables, prefix-only dry-run and production commands, GCS cache headers, Cloudflare/DNS assumptions, rollback, and troubleshooting.

Legacy derivatives under `public/images/` remain until upload verification and explicit approval to remove them from Git; new files there are ignored.

## Notes

- Photography is the focus; keep the interface minimal and editorial.
- Publishing remains Git-based for metadata and website source: collection YAML and fingerprinted manifests are committed, while derivatives are uploaded to R2 and kept out of Git going forward.
- This site is independent from the main personal site and personal photo archive.
