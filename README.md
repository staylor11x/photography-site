# photography-site

Personal photography website for curated collections.

## Status

Phase 2 technical foundation. The Astro site, homepage collection index, collection pages, and content validation are implemented with sample content. Image processing and deployment are tracked in issues #3-#4.

## Development

```bash
npm install
npm run dev
npm run build
npm run preview
```

## Repository structure

- `src/` — Astro layouts, components, pages, and styles.
- `content/collections/` — collection metadata in YAML.
- `public/images/` — website-ready image assets.
- `docs/` — design specifications and repository templates.
- `.github/` — agent definitions and repository instructions.

## Collections

Each collection is defined by one YAML file in `content/collections/`. Collection pages are generated at `/collections/<slug>/`.

Required fields:

- `schemaVersion` — currently `1`.
- `title`
- `slug` — lowercase letters, numbers, and hyphens.
- `year`
- `cover`
- `layout` — `standard`, `wide`, `portrait`, or `dark`.
- `images` — one or more entries with a `file` and optional `caption`.

Optional fields:

- `description`
- `orientation` — `landscape` or `portrait`; defaults to `landscape`.
- `theme.background` and `theme.foreground` — 3-, 6-, or 8-digit hex colours.

Cover and image paths resolve relative to `/images/<slug>/` unless the value starts with `/`.

Theme colours default to the Phase 1 off-white palette. The `dark` layout defaults to a dark background with light text. An explicit collection theme overrides those defaults.

Build-time validation checks the YAML schema, required fields, duplicate slugs, layout values, colour values, and cover/image file references.

Sample collections currently use placeholder SVGs. Real photographs and responsive WebP/AVIF derivatives are added in later Phase 2 work.

## Notes

- Photography is the focus; keep the interface minimal and editorial.
- Publishing remains Git-based: prepared images plus a YAML file.
- This site is independent from the main personal site and personal photo archive.
