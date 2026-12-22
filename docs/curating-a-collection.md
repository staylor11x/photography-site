# Curating a collection

This guide covers the complete local workflow for adding a real photography collection, from selected exports to verified R2 derivatives, a validated local preview, and a Git pull request.

Image hosting is Cloudflare R2; provision it and configure local `rclone` with [Cloudflare R2 setup](r2-setup.md). Static-site deployment is separate; see [Deployment](deployment.md).

## Overview

The publishing flow has five parts:

1. Put selected website-ready exports in a local input folder.
2. Run the image processor to stage fingerprinted derivatives, build the manifest, and generate a starter collection YAML.
3. Upload the staged derivatives to R2, remove stale objects under that collection's prefix after the new files verify, and run the final checksum check; use `--publish` so the manifest is only finalized after verification.
4. Review and edit the generated YAML metadata and captions.
5. Validate, preview, and commit only the manifest, YAML, and website source.

Input exports and generated image binaries are not committed. The manifests, collection YAML, and website source are committed.

```text
publishing/<slug>/                  Local input only, ignored by Git
publishing/processed/<slug>/        Staged fingerprinted derivatives, ignored
publishing/backup/                  Local backups, ignored
content/manifests/<slug>.json       Image manifest, committed
content/collections/<slug>.yaml     Collection metadata, committed
content/themes/<theme>.yaml         Theme curation, committed
site.config.yaml                    R2 base URL, committed
```

## Prerequisites

- Node.js 22.23.4 or newer and npm.
- Python 3.11 or newer.
- Pillow 10.1.0 and PyYAML 6.0.2, installed from the documented requirements file.
- A small, deliberately selected set of exported photographs.
- For uploading or auditing: `rclone` configured with the bucket-scoped R2 token as described in [Cloudflare R2 setup](r2-setup.md). Ordinary offline processing does not need `rclone` or credentials.

Install the image-processing dependencies from the repository root:

```bash
python -m pip install -r scripts/requirements.txt
```

## Themes

Themes are defined by one YAML file per theme in `content/themes/`; the filename is the theme slug and URL path. A theme's display title defaults to the slug title-cased (`street-photography` becomes `Street Photography`) and can be overridden with `title`. Slugs use lowercase letters, numbers, and hyphens, must be unique, and cannot be `collections` or `images`.

Each theme file has a unique integer `order` for homepage ordering, an optional `featured` collection slug, and a non-empty `collections` list in display order:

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

A collection can be listed in multiple theme files. `featured` must be one of that file's collections and defaults to the first collection when omitted. Add a collection to a theme by adding its slug to the desired position in the theme file; reorder collections by reordering that list. Reorder themes by changing their `order` values and run `npm run build`. Theme files must reference existing collections, and every collection must appear in at least one theme.

Theme file fields:

- `schemaVersion` — currently `1`.
- `title` — optional display title; defaults to the title-cased filename slug.
- `order` — required unique integer for homepage ordering; lower numbers appear first.
- `featured` — optional collection slug whose cover represents the theme on the homepage; must be listed under `collections`; defaults to the first collection.
- `collections` — required non-empty list of existing collection slugs in display order.

## 1. Choose the collection slug

Use a lowercase slug with letters, numbers, and hyphens only:

```text
coastal-morning
winter-fields
studio-tests
```

Slugs must be unique across `content/collections/`. Do not reuse an existing collection slug unless you intentionally want to replace that collection.

The slug controls the staging folder, manifest path, R2 object prefix, and collection URL:

```text
publishing/processed/<slug>/
content/manifests/<slug>.json
photography/images/<slug>/... on R2
https://images.scott-taylor11.com/photography/images/<slug>/<file>
/photography/collections/<slug>/
```

## 2. Select and export the photographs

Choose a small, coherent set of photographs for the collection. Export only website-ready copies from your editing workflow. Never use the website pipeline to read from, move, or modify originals, RAW files, or personal-archive sources.

Supported input formats:

```text
.jpg .jpeg .png .webp .tif .tiff .bmp
```

RAW and HEIC files are not supported by the current processor.

Export recommendations:

- Use sRGB JPEGs unless there is a reason to use another supported format.
- Use a long edge of at least 2400 pixels to get the full large variant. The processor never upscales.
- Preserve the original aspect ratio. The processor does not crop.
- Remove unwanted photographs before processing rather than deleting generated files afterwards.
- Keep the selected order intentional. The processor sorts source files by filename.

## 3. Place the exports in the publishing folder

Create this folder in the repository:

```text
C:\Dev\photography-site\publishing\<slug>\
```

For example:

```text
C:\Dev\photography-site\publishing\coastal-morning\
  01.jpg
  02.jpg
  03.jpg
```

Naming rules:

- Use lowercase filenames.
- Use sequential, zero-padded names: `01.jpg`, `02.jpg`, `03.jpg`.
- Keep the same number of digits if the collection is large, for example `001.jpg` through `120.jpg`.
- Do not use spaces or duplicate stems. `01.jpg` and `01.png` in the same folder are rejected because both have the stem `01`.
- The filename becomes the manifest key used by the YAML file, so keep it stable after publishing.

The `publishing/` folder is ignored by Git. Do not stage or commit its contents. Generated derivatives live under `publishing/processed/<slug>/`; only `content/manifests/<slug>.json`, `content/collections/<slug>.yaml`, and website source belong in Git.

## 4. Process the images and generate the YAML

Run the processor from the repository root for an offline staging pass:

```bash
python scripts/process_images.py publishing/<slug> <slug>
```

Example:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning
```

This offline pass stages derivatives, writes `content/manifests/<slug>.json` for validation, and generates the starter YAML. It does not upload or verify R2 objects, so image binaries will not load until published and verified, and you should not commit that offline manifest. Once [Cloudflare R2 setup](r2-setup.md) is complete, run with `--publish` (and only with approval to upload) to upload, verify, and then write the manifest:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning --publish
```

Do not load or refresh a preview using an offline manifest before `--publish` finishes. Cloudflare can cache a 404 for a requested image URL before its R2 object exists, and the one-year image cache will keep serving that miss even after upload succeeds. If that happens, purge that exact image URL in Cloudflare; rerunning the processor does not fix the cached response because the fingerprinted URL is unchanged.

Theme membership is managed separately in `content/themes/<slug>.yaml`: add the new collection slug to each theme where it should appear, in the desired display order. The processor does not edit theme files.

The processor stages responsive derivatives with per-variant 12-hex-character SHA-256 fingerprints and writes a manifest. Each fingerprint covers the variant dimensions plus the WebP and JPEG bytes; every filename uses this pattern (`<12-hex-hash>` is a placeholder; each target gets a different hash):

```text
publishing/processed/<slug>/
  01-<12-hex-hash>-600.webp
  01-<12-hex-hash>-600.jpg
  01-<12-hex-hash>-1600.webp
  01-<12-hex-hash>-1600.jpg
  01-<12-hex-hash>-2400.webp
  01-<12-hex-hash>-2400.jpg
  02-<12-hex-hash>-600.webp
  02-<12-hex-hash>-600.jpg
  ...

content/manifests/<slug>.json
```

Manifest variant paths are relative, such as `<slug>/01-<12-hex-hash>-600.webp`, and resolve against `image_base_url` in `site.config.yaml`: `https://images.scott-taylor11.com/photography/images`. The matching R2 key adds `/photography/images/` in front, for example `photography/images/<slug>/01-<12-hex-hash>-600.webp`.

It also creates a starter collection YAML file:

```text
content/collections/<slug>.yaml
```

The generated YAML includes every source image in filename order, uses the first image as the cover, derives the title from the slug, uses the current year, and sets the default layout to `standard`.

The processor:

- Applies EXIF orientation before resizing.
- Preserves aspect ratio without cropping.
- Generates 600, 1600, and 2400 pixel long-edge variants; a smaller source keeps its native size and is not upscaled.
- Writes WebP and JPEG versions of each variant.
- Clears EXIF/GPS and other metadata before saving the derivatives.
- Fingerprints each WebP/JPEG variant pair and writes a manifest that the site uses for responsive image markup and offline validation.
- With `--publish`, uploads staged derivatives to `r2:photography-images/photography/images/<slug>/` using `rclone copy` with one-year immutable cache headers. Once the staged files pass a one-way checksum check, it removes remote objects under that collection's prefix that are not in the staging folder, runs an exact `rclone check`, and writes or replaces `content/manifests/<slug>.json` only after all steps succeed. Cleanup is scoped to the collection prefix and never removes objects from other collections.
- Generates the starter YAML file unless `--no-yaml` is passed.

The processor does not modify the source exports. An existing manifest is left unchanged if processing or `--publish` verification fails.

Optional YAML generation flags:

```text
--title "Coastal Morning"      Collection title; defaults to the slug in title case
--year 2026                    Collection year; defaults to the current year
--layout wide                  standard, wide, portrait, dark, or grid; defaults to standard
--columns 2                    Desktop column count for grid: 1, 2, 3, or 4; defaults to 3
--orientation portrait         landscape or portrait; defaults to the cover image orientation
--description "..."            Optional collection description
--cover 02.jpg                 Source filename to use as cover; defaults to the first image
--overwrite-yaml               Regenerate an existing YAML file, discarding manual edits
--no-yaml                      Process images without generating a YAML file
```

Other useful flags include `--staging-dir`, `--manifest-dir`, and `--publish`. The `--audit` mode compares every remote object under the shared `/photography/images/` prefix with all committed manifests; run it after publishing to confirm no missing or orphaned objects remain.

Example with metadata options:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning --title "Coastal Morning" --year 2026 --layout wide --description "A study of early light along the coast."
```

If `content/collections/<slug>.yaml` already exists, the processor leaves it unchanged so manual captions and metadata are not lost. To regenerate it from scratch, pass `--overwrite-yaml`.

### Check metadata stripping

Spot-check the staged derivatives with Pillow:

```bash
python -c "from pathlib import Path; from PIL import Image; [print(p.name, 'exif=', len(im.getexif()), 'gps=', bool(im.getexif().get_ifd(34853))) for p in sorted(Path('publishing/processed/<slug>').glob('*')) if p.suffix.lower() in {'.jpg', '.jpeg', '.webp'} for im in [Image.open(p)]]"
```

Replace `<slug>` with the collection slug. Each derivative should report:

```text
exif= 0 gps= False
```

Do not upload or publish derivatives that still contain EXIF or GPS metadata.

## 5. Review and edit the generated YAML

Open `content/collections/<slug>.yaml`. The processor generates the structure, image list, cover, slug, year, orientation, and layout, so you do not need to type filenames manually.

Example generated file after editing the title, description, layout, and captions:

```yaml
schemaVersion: 1
title: "Coastal Morning"
slug: coastal-morning
year: 2026
orientation: landscape
description: "A short editorial description of the collection."
cover: "01.jpg"
layout: wide
images:
  - file: "01.jpg"
  - file: "02.jpg"
    caption: "Optional caption for the second image."
    fullRow: true
  - file: "03.jpg"
    center: true
```

Edit the generated values as needed:

- Set the final `title`, `year`, `layout`, and optional `description`.
- Add the collection slug to each relevant `content/themes/<theme>.yaml` file, in the position where it should appear on that theme’s page.
- To choose which collection cover represents a theme on the homepage, set the theme file’s `featured` value to that collection’s slug.
- For `grid`, set `columns` to `1`, `2`, `3`, or `4` for the desktop column count (defaults to `3`). Tablet screens drop to at most two columns and mobile screens drop to one. The grid flows images into the shortest column and caps portrait height when one or two columns are shown.
- Add captions to individual images under `images`.
- Add `fullRow: true` to an image entry in a `grid` collection to give that photo its own full-width row at every breakpoint. Its height is capped at the viewport height minus 12rem, so tall images still fit a laptop screen.
- Add `center: true` to an image entry in a `grid` collection to give that photo its own row centered at normal grid-column width, keeping the portrait height cap.
- Add `size: xs`, `s`, `m`, `l`, or `xl` to reduce a photo to 25%, 40%, 60%, 80%, or 100% of its normal width. This is useful for square images that would otherwise dominate a grid column. `fullRow: true` takes precedence.
- Add optional `colors.background` and `colors.foreground` overrides.
- Reorder entries under `images` to change display order.
- Change `cover` if a different image should represent the collection on the homepage.

Do not rename the `file` or `cover` values unless the corresponding source filename and manifest key also change.

Required fields:

- `schemaVersion` — currently `1`.
- `title` — display title.
- `slug` — must match the YAML filename, output folder, and collection URL.
- `year` — collection year.
- `cover` — manifest key for the collection cover image.
- `layout` — `standard`, `wide`, `portrait`, `dark`, or `grid`.
- `images` — one or more entries with a `file` and optional `caption`.

See `content/collection.example.yaml` for an annotated example showing every available field.

Optional fields:

- `description` — short collection introduction.
- `orientation` — `landscape` or `portrait`; defaults to `landscape`.
- `columns` — desktop column count for `grid`: `1`, `2`, `3`, or `4`; defaults to `3`.
- `colors.background` and `colors.foreground` — 3-, 6-, or 8-digit hex colours.
- `fullRow` — set `true` on an image entry in a `grid` collection so the photo takes up its own full-width row at every breakpoint. The image height is capped at the viewport height minus 12rem and centered when the cap narrows it. Defaults to `false`; ignored in single-column layouts.
- `center` — set `true` on an image entry in a `grid` collection so the photo gets its own row, centered at normal grid-column width with the portrait height cap retained. Defaults to `false`; ignored in single-column layouts.
- `size` — set `xs`, `s`, `m`, `l`, or `xl` on an image entry to limit the photo to 25%, 40%, 60%, 80%, or 100% of its normal width. Defaults to 100%; ignored when `fullRow` is `true`.

Layout presets:

- `standard` — default single column, up to 68rem wide.
- `wide` — wider single column, up to 92rem wide.
- `portrait` — narrower single column, up to 44rem wide.
- `grid` — flows images into the configured desktop column count (`columns`) with shorter images filling gaps beneath taller neighbours, at most two columns on tablets, and one on mobile. Portrait height is capped when one or two columns are visible. `center: true` gives an image its own centered row at normal column width; `fullRow: true` gives it a full-width row with its height capped to fit a laptop screen. `size` limits an image within its normal slot.
- `dark` — standard width with dark background and light text by default.

Use manifest keys for `cover` and `file`:

```yaml
cover: 01.jpg
images:
  - file: 01.jpg
```

Do not use derivative filenames such as `01-a81c93d2f0e4-2400.webp` in the YAML.

The order of entries under `images` is the display order. The cover must reference an image that exists in the manifest. It does not have to be the first image, but it usually should be the intended homepage image.

Optional colour override:

```yaml
colors:
  background: "#F3F1EB"
  foreground: "#292929"
```

## 6. Validate and preview locally

Build the site to run content and offline image-manifest validation:

```bash
npm run build
```

Validation reads `site.config.yaml` and `content/manifests/`; it does not read image binaries or contact R2. The build fails when:

- `site.config.yaml` is missing or `image_base_url` is not a valid absolute HTTPS base URL without credentials, query, or fragment.
- A collection or theme file is invalid: a required field is missing, a slug is duplicated, or a layout or colour value is invalid.
- A theme file has an invalid, duplicate, or reserved filename slug; a duplicate `order`; an empty `collections` list; a duplicate collection within its list; a missing collection reference; or a `featured` slug not listed under `collections`.
- A collection is not referenced by any theme file.
- A manifest is missing, invalid JSON, or does not match its collection slug.
- A manifest path is unsafe, does not use `<slug>/...` relative to the image base URL, lacks a 12-hex fingerprint, has a mismatched WebP/JPEG fingerprint or width, has duplicate variants, or does not cover exactly the `600`, `1600`, and `2400` targets.
- The product dimensions do not match the largest variant.
- The cover or a referenced image is missing from the manifest.

Start the development server:

```bash
npm run dev
```

Open `http://localhost:4321/photography/` (or the URL printed by Astro if it uses a different port). Astro Content Collections watch `content/collections/`, `content/themes/`, `content/manifests/`, and `site.config.yaml`; editing, adding, or removing any of them refreshes the preview without restarting. Invalid YAML or schema errors are shown in the dev overlay and recover after the file is fixed.

Images load from the configured R2 base URL, so complete the R2 setup and publish/verify the derivatives first. The build and page markup can still be checked offline, but image binaries will not load from a local `dist/` or `public/` path.

Check:

- The collection appears on the homepage with the intended cover.
- `/photography/collections/<slug>/` shows the images in YAML order.
- Captions appear on the intended images.
- The layout preset and theme look correct.
- Images are sharp and correctly sized.
- Desktop, tablet, and mobile widths have sensible spacing and editorial rhythm.
- There are no broken images or obvious layout shifts.

To check the production build locally:

```bash
npm run build
npm run preview
```

Preview also uses the `/photography/` base path; open `http://localhost:4321/photography/`.

## 7. Commit and open a pull request

Stage only the intended files:

```text
site.config.yaml                    if changed
content/manifests/<slug>.json       only after upload verification for a new/updated collection
content/collections/<slug>.yaml
```

Do not stage:

```text
publishing/<slug>/
publishing/processed/<slug>/
publishing/backup/
public/images/
rclone configuration or credentials
```

The first three are local working data; `public/images/` is legacy tracked content that requires a separately approved cleanup after verified upload. Never stage or paste secrets.

Create a feature branch, commit the collection, push it, and open a pull request. The CI build job runs `npm run build` and validates the collection and manifest references offline. Merge after the build check passes. Deployment is separate; see [Deployment](deployment.md).

## Rerunning the processor

Rerunning the processor for the same source files produces the same fingerprinted derivative filenames. If sources are edited, added, removed, or renamed, new fingerprints and filenames are generated. The processor removes stale managed derivative files from the local staging folder automatically after generation. With `--publish` or `--publish-staged`, stale remote derivatives under the collection's R2 prefix are also removed automatically: the new staged files are uploaded and one-way verified first, then any remote objects not in the staging folder are deleted, and an exact `rclone check` confirms the final state. Other collections are never touched.

An existing `content/collections/<slug>.yaml` is left unchanged by default so captions and manual metadata are not lost. If the source selection changed, either add or remove the affected `images` entries manually, or pass `--overwrite-yaml` to regenerate the YAML from the current source files. Regenerating discards captions and other manual edits.

If you change the source selection:

1. Rerun the processor, using `--publish` when ready to upload and verify. It cleans stale managed files from the local staging folder, uploads the current files, verifies them, removes stale remote derivatives under that collection's prefix, and runs the final exact check.
2. Update the YAML manually, or rerun with `--overwrite-yaml` and reapply intended metadata and captions.
3. Run `npm run build` again.
4. Run `--audit` and confirm it reports no missing or orphaned objects.

Never delete or overwrite source photographs. If you are unsure, use a new slug instead.

## Troubleshooting

### No supported images found

Confirm the input folder exists and contains files with a supported extension. The processor does not recurse into subfolders.

### Duplicate image stem

Two source files share the same name without their extension, such as `01.jpg` and `01.png`. Rename or remove one of them.

### Collection name must use lowercase letters, numbers, and hyphens

Use a slug such as `coastal-morning`, not `Coastal Morning`, `coastal_morning`, or `coastal/morning`.

### Theme or collection reference is invalid

Theme files live in `content/themes/<slug>.yaml`. Each must have a unique `order`, a non-empty `collections` list of existing collection slugs, and, if set, a `featured` slug from that list. Every collection must appear in at least one theme file. Fix the reported theme or collection YAML, then run `npm run build`.

### Image not found in manifest

The `cover` or `images[].file` value does not exactly match a source filename key in `content/manifests/<slug>.json`. Check spelling, extension, and case, and confirm the manifest was written after successful processing.

### Image URL returns 404 even though the file is on R2

Cloudflare may have cached a 404 response if the URL was requested before the upload completed, usually after previewing an offline manifest. Confirm the object exists with `rclone lsf` and `rclone check`, then purge that exact URL in Cloudflare (**Caching > Configuration > Purge Cache > Custom Purge**) and hard-refresh. Rerunning the processor alone does not clear the cached 404 because the fingerprinted URL is unchanged.

### Missing or invalid manifest

Run the processor and publish/verify it. The build fails if the manifest is missing, malformed, has unsafe or non-fingerprinted paths, has mismatched WebP/JPEG fingerprints or target widths, or does not cover the 600, 1600, and 2400 targets.

### Publish verification failed

Check the `rclone` remote name (`r2`), bucket (`photography-images`), scoped token, and network access. Stale remote objects are only removed after the uploaded files pass the one-way check, and the manifest is not written or replaced until the final exact `rclone check` succeeds; fix the issue and rerun `--publish`.

### Collection YAML already exists

The processor leaves existing YAML unchanged to protect manual edits. Update the file manually, or rerun with `--overwrite-yaml` to regenerate it from the current source filenames.

### Build reports invalid YAML

Check indentation, field names, hex colours, and the `layout` value. Run `npm run build` after each fix.

### Published derivatives still contain metadata

Do not publish them. Rerun the processor from the selected source exports, then repeat the metadata check. If metadata remains, stop and report the source file and derivative names.

### Stale images after rerunning

When sources are removed or renamed, rerun with `--publish` to clean local and remote stale derivatives under that collection's prefix automatically. The new staged files are verified before stale remote objects are deleted. Run `--audit` afterward to confirm remote objects match the committed manifests.

## Collection checklist

- [ ] Slug is lowercase and unique.
- [ ] Collection is listed in the relevant `content/themes/<theme>.yaml` file(s) in the desired order.
- [ ] Selected exports are in `publishing/<slug>/`.
- [ ] Source filenames are sequential and lowercase.
- [ ] R2 setup and local `rclone` are configured; upload approval was obtained.
- [ ] Processor completed and staged fingerprinted derivatives under `publishing/processed/<slug>/`.
- [ ] Metadata check reports no EXIF or GPS.
- [ ] `--publish` succeeded, or the uploaded derivatives were otherwise verified before committing the manifest.
- [ ] `content/manifests/<slug>.json` was written after verification.
- [ ] Generated YAML was reviewed and edited as needed.
- [ ] YAML uses manifest keys for cover and images.
- [ ] Image order and captions are intentional.
- [ ] Layout and optional metadata are deliberate.
- [ ] `npm run build` passes.
- [ ] Homepage and collection page were checked at desktop, tablet, and mobile widths.
- [ ] Only `site.config.yaml` (if changed), the verified manifest, and the YAML are staged.
- [ ] CI build validation passes on the pull request.
