# Curating a collection

This guide covers the complete local workflow for adding a real photography collection, from selected exports to a validated local preview and Git pull request.

Deployment is a separate step. See [Deployment](deployment.md) for the GCS prefix deployment setup.

## Overview

The publishing flow has four parts:

1. Put selected website-ready exports in a local input folder.
2. Run the image processor to create responsive derivatives, a manifest, and a starter collection YAML file.
3. Review and edit the generated YAML metadata and captions.
4. Validate, preview, and commit only the published assets and metadata.

The input exports are not committed. The generated web assets and the YAML file are committed.

```text
publishing/<slug>/                  Local input only, ignored by Git
public/images/<slug>/               Generated web assets, committed
content/collections/<slug>.yaml     Collection metadata, committed
```

## Prerequisites

- Node.js 22.23.4 or newer and npm.
- Python 3.11 or newer.
- Pillow 10.1.0, installed from the documented requirements file.
- A small, deliberately selected set of exported photographs.

Install the image-processing dependency from the repository root:

```bash
python -m pip install -r scripts/requirements.txt
```

## 1. Choose the collection slug

Use a lowercase slug with letters, numbers, and hyphens only:

```text
coastal-morning
winter-fields
studio-tests
```

Slugs must be unique across `content/collections/`. Do not reuse an existing collection slug unless you intentionally want to replace that collection.

The slug controls the output folder and the collection URL:

```text
public/images/<slug>/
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

The `publishing/` folder is ignored by Git. Do not stage or commit its contents. Only the processed assets in `public/images/<slug>/` belong in the repository.

## 4. Process the images and generate the YAML

Run the processor from the repository root:

```bash
python scripts/process_images.py publishing/<slug> <slug> --theme travel
```

Example:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning --theme travel
```

Use `--theme abstract` or `--theme travel` to assign the collection to its homepage theme. `--theme` is required when generating YAML; pass `--no-yaml` if you only want to process images.

The processor creates responsive derivatives and a manifest:

```text
public/images/<slug>/
  01-600.webp
  01-600.jpg
  01-1600.webp
  01-1600.jpg
  01-2400.webp
  01-2400.jpg
  02-600.webp
  02-600.jpg
  ...
  manifest.json
```

It also creates a starter collection YAML file:

```text
content/collections/<slug>.yaml
```

The generated YAML includes every source image in filename order, uses the first image as the cover, derives the title from the slug, uses the current year, sets the selected `theme`, and sets the default layout to `standard`.

The processor:

- Applies EXIF orientation before resizing.
- Preserves aspect ratio without cropping.
- Generates 600, 1600, and 2400 pixel long-edge variants, or smaller variants when the source is smaller.
- Writes WebP and JPEG versions of each variant.
- Clears metadata before saving the published derivatives.
- Writes a manifest that the site uses for responsive image markup and validation.
- Generates the starter YAML file unless `--no-yaml` is passed.

The processor does not modify the source exports.

Optional YAML generation flags:

```text
--title "Coastal Morning"      Collection title; defaults to the slug in title case
--year 2026                    Collection year; defaults to the current year
--theme travel                 abstract or travel; required when generating YAML
--layout wide                  standard, wide, portrait, dark, or grid; defaults to standard
--columns 2                    Desktop column count for grid: 1, 2, 3, or 4; defaults to 3
--orientation portrait         landscape or portrait; defaults to the cover image orientation
--description "..."            Optional collection description
--cover 02.jpg                 Source filename to use as cover; defaults to the first image
--overwrite-yaml               Regenerate an existing YAML file, discarding manual edits
--no-yaml                      Process images without generating a YAML file
```

Example with metadata options:

```bash
python scripts/process_images.py publishing/coastal-morning coastal-morning --title "Coastal Morning" --year 2026 --theme travel --layout wide --description "A study of early light along the coast."
```

If `content/collections/<slug>.yaml` already exists, the processor leaves it unchanged so manual captions and metadata are not lost. To regenerate it from scratch, pass `--overwrite-yaml`.

### Check metadata stripping

Spot-check the generated derivatives with Pillow:

```bash
python -c "from pathlib import Path; from PIL import Image; [print(p.name, 'exif=', len(im.getexif()), 'gps=', bool(im.getexif().get_ifd(34853))) for p in sorted(Path('public/images/<slug>').glob('*')) if p.suffix.lower() in {'.jpg', '.jpeg', '.webp'} for im in [Image.open(p)]]"
```

Replace `<slug>` with the collection slug. Each derivative should report:

```text
exif= 0 gps= False
```

Do not publish derivatives that still contain EXIF or GPS metadata.

## 5. Review and edit the generated YAML

Open `content/collections/<slug>.yaml`. The processor generates the structure, image list, cover, slug, year, orientation, and layout, so you do not need to type filenames manually.

Example generated file after editing the title, description, layout, and captions:

```yaml
schemaVersion: 1
title: "Coastal Morning"
slug: coastal-morning
year: 2026
theme: travel
orientation: landscape
description: "A short editorial description of the collection."
cover: "01.jpg"
layout: wide
images:
  - file: "01.jpg"
  - file: "02.jpg"
    caption: "Optional caption for the second image."
  - file: "03.jpg"
```

Edit the generated values as needed:

- Set the final `title`, `year`, `theme`, `layout`, and optional `description`.
- To choose which collection cover represents a theme on the homepage, add `featured: true` to one collection per theme.
- For `grid`, set `columns` to `1`, `2`, `3`, or `4` for the desktop column count (defaults to `3`). Tablet screens drop to at most two columns and mobile screens drop to one. The grid flows images into the shortest column and caps portrait height when one or two columns are shown.
- Add captions to individual images under `images`.
- Add optional `colors.background` and `colors.foreground` overrides.
- Reorder entries under `images` to change display order.
- Change `cover` if a different image should represent the collection on the homepage.

Do not rename the `file` or `cover` values unless the corresponding source filename and manifest key also change.

Required fields:

- `schemaVersion` — currently `1`.
- `title` — display title.
- `slug` — must match the YAML filename, output folder, and collection URL.
- `year` — collection year.
- `theme` — `abstract` or `travel`; assigns the collection to its homepage theme.
- `cover` — manifest key for the collection cover image.
- `layout` — `standard`, `wide`, `portrait`, `dark`, or `grid`.
- `images` — one or more entries with a `file` and optional `caption`.

See `content/collection.example.yaml` for an annotated example showing every available field.

Optional fields:

- `description` — short collection introduction.
- `orientation` — `landscape` or `portrait`; defaults to `landscape`.
- `columns` — desktop column count for `grid`: `1`, `2`, `3`, or `4`; defaults to `3`.
- `featured` — set to `true` on one collection per theme to use its cover on the homepage.
- `order` — controls list position within its theme; lower numbers appear first. Collections without an `order` follow numbered collections, then fall back to newest year and title.
- `colors.background` and `colors.foreground` — 3-, 6-, or 8-digit hex colours.

Layout presets:

- `standard` — default single column, up to 68rem wide.
- `wide` — wider single column, up to 92rem wide.
- `portrait` — narrower single column, up to 44rem wide.
- `grid` — flows images into the configured desktop column count (`columns`) with shorter images filling gaps beneath taller neighbours, at most two columns on tablets, and one on mobile. Portrait height is capped when one or two columns are visible.
- `dark` — standard width with dark background and light text by default.

Use manifest keys for `cover` and `file`:

```yaml
cover: 01.jpg
images:
  - file: 01.jpg
```

Do not use derivative filenames such as `01-2400.webp` in the YAML.

The order of entries under `images` is the display order. The cover must reference an image that exists in the manifest. It does not have to be the first image, but it usually should be the intended homepage image.

Optional colour override:

```yaml
colors:
  background: "#F3F1EB"
  foreground: "#292929"
```

## 6. Validate and preview locally

Build the site to run content and image validation:

```bash
npm run build
```

The build fails when:

- YAML is invalid.
- A required field is missing.
- A slug is duplicated.
- A layout or colour value is invalid.
- The manifest is missing.
- The cover or a referenced image is missing from the manifest.
- A WebP or JPEG derivative referenced by the manifest is missing.

Start the development server:

```bash
npm run dev
```

Open `http://localhost:4321/photography/` (or the URL printed by Astro if it uses a different port).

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
content/collections/<slug>.yaml
public/images/<slug>/
```

Do not stage:

```text
publishing/<slug>/
```

Create a feature branch, commit the collection, push it, and open a pull request. The CI build job runs `npm run build` and validates the collection and image references.

Merge after the build check passes. Deployment is separate; see [Deployment](deployment.md).

## Rerunning the processor

Rerunning the processor for the same slug overwrites generated derivatives for the current source files, but it does not remove old derivatives for files that were removed or renamed.

An existing `content/collections/<slug>.yaml` is left unchanged by default so captions and manual metadata are not lost. If the source selection changed, either add or remove the affected `images` entries manually, or pass `--overwrite-yaml` to regenerate the YAML from the current source files. Regenerating discards captions and other manual edits.

If you change the source selection:

1. Confirm which generated files are stale.
2. Remove only the stale generated files from `public/images/<slug>/`.
3. Rerun the processor.
4. Update the YAML manually, or rerun with `--overwrite-yaml` and reapply intended metadata and captions.
5. Run `npm run build` again.

Never delete or overwrite source photographs. If you are unsure, use a new slug instead.

## Troubleshooting

### No supported images found

Confirm the input folder exists and contains files with a supported extension. The processor does not recurse into subfolders.

### Duplicate image stem

Two source files share the same name without their extension, such as `01.jpg` and `01.png`. Rename or remove one of them.

### Collection name must use lowercase letters, numbers, and hyphens

Use a slug such as `coastal-morning`, not `Coastal Morning`, `coastal_morning`, or `coastal/morning`.

### Image not found in manifest

The `cover` or `images[].file` value does not exactly match a source filename key in `manifest.json`. Check spelling, extension, and case.

### Missing WebP or JPEG variant

The manifest references a derivative that is not present in `public/images/<slug>/`. Rerun the processor or restore the missing generated file.

### Collection YAML already exists

The processor leaves existing YAML unchanged to protect manual edits. Update the file manually, or rerun with `--overwrite-yaml` to regenerate it from the current source filenames.

### Build reports invalid YAML

Check indentation, field names, hex colours, and the `layout` value. Run `npm run build` after each fix.

### Published derivatives still contain metadata

Do not publish them. Rerun the processor from the selected source exports, then repeat the metadata check. If metadata remains, stop and report the source file and derivative names.

### Stale images after rerunning

Old generated files remain when sources are removed or renamed. Remove only the stale generated derivatives and rebuild.

## Collection checklist

- [ ] Slug is lowercase and unique.
- [ ] Collection `theme` is set to `abstract` or `travel`.
- [ ] Selected exports are in `publishing/<slug>/`.
- [ ] Source filenames are sequential and lowercase.
- [ ] Processor completed and generated `public/images/<slug>/manifest.json`.
- [ ] Metadata check reports no EXIF or GPS.
- [ ] Generated YAML was reviewed and edited as needed.
- [ ] YAML uses manifest keys for cover and images.
- [ ] Image order and captions are intentional.
- [ ] Layout and optional theme are deliberate.
- [ ] `npm run build` passes.
- [ ] Homepage and collection page were checked at desktop, tablet, and mobile widths.
- [ ] Only the YAML and `public/images/<slug>/` are staged.
- [ ] CI build validation passes on the pull request.
