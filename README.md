# photography-site

Personal photography website for curated collections.

## Status

Phase 2 technical foundation. The Astro site and homepage collection index are implemented with sample content. Collection pages, image processing, and deployment are tracked in issues #2-#4.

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

Each collection is defined by one YAML file in `content/collections/`. The homepage reads `title`, `slug`, `year`, `orientation`, and `cover` from each file.

Cover paths resolve relative to `/images/<slug>/` unless the value starts with `/`.

Sample collections currently use placeholder SVGs. Real photographs and responsive WebP/AVIF derivatives are added in later Phase 2 work.

## Notes

- Photography is the focus; keep the interface minimal and editorial.
- Publishing remains Git-based: prepared images plus a YAML file.
- This site is independent from the main personal site and personal photo archive.
