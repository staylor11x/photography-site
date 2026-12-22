import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'astro/zod';

export type CollectionLayout = 'standard' | 'wide' | 'portrait' | 'dark' | 'grid';
export type CollectionOrientation = 'landscape' | 'portrait';
export type ThemeSlug = string;

export interface CollectionColors {
  background: string;
  foreground: string;
}

export interface ResponsiveImageVariant {
  width: number;
  height: number;
  webpUrl: string;
  jpgUrl: string;
}

export interface ResponsiveImage {
  file: string;
  src: string;
  width: number;
  height: number;
  variants: ResponsiveImageVariant[];
}

export interface CollectionImage extends ResponsiveImage {
  caption?: string;
  fullRow?: boolean;
  center?: boolean;
}

export interface Collection {
  schemaVersion: 1;
  title: string;
  slug: string;
  year: number;
  description?: string;
  orientation: CollectionOrientation;
  cover: string;
  coverImage: ResponsiveImage;
  colors: CollectionColors;
  layout: CollectionLayout;
  columns: number;
  images: CollectionImage[];
}

export interface CollectionSummary {
  title: string;
  slug: string;
  year: number;
  orientation: CollectionOrientation;
  coverImage: ResponsiveImage;
}

export interface Theme {
  slug: ThemeSlug;
  title: string;
  order: number;
  featured?: ThemeSlug;
  collections: Collection[];
}

export interface ThemeSummary {
  slug: ThemeSlug;
  title: string;
  coverImage: ResponsiveImage;
}

const collectionsDirectory = join(process.cwd(), 'content', 'collections');
const themesDirectory = join(process.cwd(), 'content', 'themes');
const manifestsDirectory = join(process.cwd(), 'content', 'manifests');
const siteConfigPath = join(process.cwd(), 'site.config.yaml');
const TARGET_LONG_EDGES = [600, 1600, 2400] as const;
const fingerprintedFilenamePattern = /^([0-9a-f]{12})-(600|1600|2400)\.(webp|jpg)$/;

const themeSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must use lowercase letters, numbers, and hyphens');

const reservedThemeSlugs = new Set(['collections', 'images']);

const siteConfigSchema = z
  .object({
    image_base_url: z.string().trim().min(1, 'must be a non-empty URL'),
  })
  .strict();

const hexColour = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'must be a 3-, 6-, or 8-digit hex colour');

const collectionSchema = z
  .object({
    schemaVersion: z.literal(1),
    title: z.string().trim().min(1),
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    year: z.number().int(),
    description: z.string().trim().optional(),
    orientation: z.enum(['landscape', 'portrait']).optional(),
    cover: z.string().trim().min(1),
    colors: z
      .object({
        background: hexColour.optional(),
        foreground: hexColour.optional(),
      })
      .optional(),
    layout: z.enum(['standard', 'wide', 'portrait', 'dark', 'grid']),
    columns: z.number().int().min(1).max(4).optional(),
    images: z
      .array(
        z.object({
          file: z.string().trim().min(1),
          caption: z.string().trim().optional(),
          fullRow: z.boolean().optional(),
          center: z.boolean().optional(),
        }),
      )
      .min(1),
  })
  .strict();

const themeFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    title: z.string().trim().min(1).optional(),
    order: z.number().int(),
    featured: themeSlugSchema.optional(),
    collections: z.array(themeSlugSchema).min(1),
  })
  .strict();

const manifestVariantSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  webp: z.string().trim().min(1),
  jpg: z.string().trim().min(1),
});

const manifestImageSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  variants: z.array(manifestVariantSchema).min(1),
});

const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  collection: z.string().trim().min(1),
  images: z.record(z.string(), manifestImageSchema),
});

type ImageManifest = z.infer<typeof manifestSchema>;
type VariantPath = {
  hash: string;
  target: string;
};

interface SiteConfig {
  imageBaseUrl: string;
}

const defaultColors: Record<CollectionLayout, CollectionColors> = {
  standard: { background: '#F3F1EB', foreground: '#292929' },
  wide: { background: '#F3F1EB', foreground: '#292929' },
  portrait: { background: '#F3F1EB', foreground: '#292929' },
  dark: { background: '#171717', foreground: '#F3F1EB' },
  grid: { background: '#F3F1EB', foreground: '#292929' },
};

function getCollectionFiles(): string[] {
  return readdirSync(collectionsDirectory)
    .filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'))
    .sort();
}

function getThemeFiles(): string[] {
  if (!existsSync(themesDirectory)) {
    return [];
  }

  return readdirSync(themesDirectory)
    .filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'))
    .sort();
}

function themeSlugFromFile(file: string): string {
  return file.replace(/\.(?:yaml|yml)$/, '');
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatSchemaError(file: string, error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join('.') : 'collection';
    return `${file}: ${field}: ${issue.message}`;
  });
}

function sortCollections(collections: Collection[]): Collection[] {
  return collections.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}

function formatThemeTitle(slug: string): string {
  return slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function readSiteConfig(errors: string[]): SiteConfig | undefined {
  if (!existsSync(siteConfigPath)) {
    errors.push('site.config.yaml: file not found');
    return undefined;
  }

  let source: unknown;
  try {
    source = parse(readFileSync(siteConfigPath, 'utf8'));
  } catch (error) {
    errors.push(`site.config.yaml: invalid YAML: ${formatError(error)}`);
    return undefined;
  }

  const parsed = siteConfigSchema.safeParse(source);
  if (!parsed.success) {
    errors.push(...formatSchemaError('site.config.yaml', parsed.error));
    return undefined;
  }

  const raw = parsed.data.image_base_url;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    errors.push('site.config.yaml: image_base_url must be a valid absolute HTTPS URL');
    return undefined;
  }

  if (url.protocol !== 'https:') {
    errors.push('site.config.yaml: image_base_url must use HTTPS');
    return undefined;
  }
  if (!url.hostname || url.username || url.password || url.search || url.hash) {
    errors.push('site.config.yaml: image_base_url must be a plain HTTPS base URL without credentials, query, or fragment');
    return undefined;
  }

  return {
    imageBaseUrl: raw.replace(/\/+$/, ''),
  };
}

function readRequiredSiteConfig(): SiteConfig {
  const errors: string[] = [];
  const siteConfig = readSiteConfig(errors);

  if (!siteConfig) {
    throw new Error(`Site configuration validation failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
  }

  return siteConfig;
}

function validateVariantPath(
  slug: string,
  sourceKey: string,
  relativePath: string,
  expectedExtension: 'webp' | 'jpg',
  field: string,
  manifestFile: string,
  seenPaths: Set<string>,
  errors: string[],
): VariantPath | undefined {
  const addError = (message: string) => errors.push(`${manifestFile}: ${field}: ${message}`);
  const isUnsafe =
    relativePath.length === 0 ||
    relativePath.startsWith('/') ||
    relativePath.includes('\\') ||
    relativePath.includes('://') ||
    relativePath.includes('?') ||
    relativePath.includes('#') ||
    /^[A-Za-z]:/.test(relativePath);

  if (isUnsafe) {
    addError(`unsafe relative path: ${JSON.stringify(relativePath)}`);
    return undefined;
  }

  const segments = relativePath.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    addError(`unsafe relative path: ${JSON.stringify(relativePath)}`);
    return undefined;
  }
  if (segments.length !== 2 || segments[0] !== slug) {
    addError(`must be a relative path under "${slug}/": ${relativePath}`);
    return undefined;
  }

  const sourceStem = sourceKey.replace(/\.[^./\\]+$/, '');
  const prefix = `${sourceStem}-`;
  if (sourceStem.length === 0 || !segments[1].startsWith(prefix)) {
    addError(`must use a fingerprinted filename for "${sourceKey}": ${relativePath}`);
    return undefined;
  }

  const match = fingerprintedFilenamePattern.exec(segments[1].slice(prefix.length));
  if (!match || match[3] !== expectedExtension) {
    addError(`must use "<stem>-<12-hex-hash>-<600|1600|2400>.${expectedExtension}": ${relativePath}`);
    return undefined;
  }

  if (seenPaths.has(relativePath)) {
    addError(`duplicate variant path: ${relativePath}`);
    return undefined;
  }
  seenPaths.add(relativePath);

  return { hash: match[1], target: match[2] };
}

function validateManifest(
  slug: string,
  manifest: ImageManifest,
  manifestFile: string,
  errors: string[],
): void {
  const entries = Object.entries(manifest.images);
  if (entries.length === 0) {
    errors.push(`${manifestFile}: images must contain at least one image`);
    return;
  }

  const seenPaths = new Set<string>();

  for (const [sourceKey, entry] of entries) {
    if (
      sourceKey.length === 0 ||
      sourceKey !== sourceKey.trim() ||
      sourceKey === '.' ||
      sourceKey === '..' ||
      sourceKey.includes('/') ||
      sourceKey.includes('\\') ||
      sourceKey.includes('\0')
    ) {
      errors.push(`${manifestFile}: unsafe image key: ${JSON.stringify(sourceKey)}`);
      continue;
    }

    const targets = new Set<string>();

    entry.variants.forEach((variant, index) => {
      const field = `images[${JSON.stringify(sourceKey)}].variants[${index}]`;
      const webp = validateVariantPath(
        slug,
        sourceKey,
        variant.webp,
        'webp',
        `${field}.webp`,
        manifestFile,
        seenPaths,
        errors,
      );
      const jpg = validateVariantPath(
        slug,
        sourceKey,
        variant.jpg,
        'jpg',
        `${field}.jpg`,
        manifestFile,
        seenPaths,
        errors,
      );

      if (!webp || !jpg) {
        return;
      }
      if (webp.hash !== jpg.hash) {
        errors.push(`${manifestFile}: ${field}: WebP and JPEG fingerprints must match`);
      }
      if (webp.target !== jpg.target) {
        errors.push(`${manifestFile}: ${field}: WebP and JPEG target widths must match`);
      }
      if (targets.has(webp.target)) {
        errors.push(`${manifestFile}: ${field}: duplicate target width ${webp.target}`);
      } else {
        targets.add(webp.target);
      }
    });

    for (const target of TARGET_LONG_EDGES) {
      if (!targets.has(String(target))) {
        errors.push(
          `${manifestFile}: images[${JSON.stringify(sourceKey)}].variants: missing ${target} WebP+JPEG target`,
        );
      }
    }

    let largest = entry.variants[0];
    for (const variant of entry.variants) {
      if (variant.width * variant.height > largest.width * largest.height) {
        largest = variant;
      }
    }
    if (largest && (entry.width !== largest.width || entry.height !== largest.height)) {
      errors.push(`${manifestFile}: images[${JSON.stringify(sourceKey)}]: dimensions must match the largest variant`);
    }
  }
}

function readManifest(slug: string, collectionFile: string, errors: string[]): ImageManifest | undefined {
  const relativeManifestPath = `content/manifests/${slug}.json`;
  const manifestPath = join(manifestsDirectory, `${slug}.json`);

  if (!existsSync(manifestPath)) {
    errors.push(`${collectionFile}: image manifest not found: ${relativeManifestPath}`);
    return undefined;
  }

  let source: unknown;
  try {
    source = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    errors.push(`${relativeManifestPath}: invalid JSON: ${formatError(error)}`);
    return undefined;
  }

  const parsed = manifestSchema.safeParse(source);
  if (!parsed.success) {
    errors.push(...formatSchemaError(relativeManifestPath, parsed.error));
    return undefined;
  }

  const manifest = parsed.data;
  if (manifest.collection !== slug) {
    errors.push(`${relativeManifestPath}: image manifest collection must be "${slug}"`);
  }

  validateManifest(slug, manifest, relativeManifestPath, errors);
  return manifest;
}

function resolveManifestImage(
  collectionFile: string,
  manifest: ImageManifest,
  imageBaseUrl: string,
  file: string,
  field: string,
  errors: string[],
): ResponsiveImage | undefined {
  const entry = manifest.images[file];
  if (!entry) {
    errors.push(`${collectionFile}: ${field}: image not found in manifest: ${file}`);
    return undefined;
  }

  const variants: ResponsiveImageVariant[] = entry.variants.map((variant) => ({
    width: variant.width,
    height: variant.height,
    webpUrl: `${imageBaseUrl}/${variant.webp}`,
    jpgUrl: `${imageBaseUrl}/${variant.jpg}`,
  }));

  const fallback = variants[variants.length - 1];
  return {
    file,
    src: fallback?.jpgUrl ?? '',
    width: entry.width,
    height: entry.height,
    variants,
  };
}

export function getCollections(): Collection[] {
  const siteConfig = readRequiredSiteConfig();
  const errors: string[] = [];
  const collections: Collection[] = [];
  const slugs = new Map<string, string>();

  for (const file of getCollectionFiles()) {
    const sourcePath = join(collectionsDirectory, file);
    let source: unknown;

    try {
      source = parse(readFileSync(sourcePath, 'utf8'));
    } catch (error) {
      errors.push(`${file}: invalid YAML: ${formatError(error)}`);
      continue;
    }

    const parsed = collectionSchema.safeParse(source);
    if (!parsed.success) {
      errors.push(...formatSchemaError(file, parsed.error));
      continue;
    }

    const input = parsed.data;
    const duplicate = slugs.get(input.slug);
    if (duplicate) {
      errors.push(`${file}: slug "${input.slug}" duplicates ${duplicate}`);
    } else {
      slugs.set(input.slug, file);
    }

    const manifest = readManifest(input.slug, file, errors);
    if (!manifest) {
      continue;
    }

    const coverImage =
      resolveManifestImage(file, manifest, siteConfig.imageBaseUrl, input.cover, 'cover', errors) ?? {
        file: input.cover,
        src: '',
        width: 0,
        height: 0,
        variants: [],
      };

    const images = input.images.map((image, index) => {
      const resolved = resolveManifestImage(
        file,
        manifest,
        siteConfig.imageBaseUrl,
        image.file,
        `images[${index}].file`,
        errors,
      );
      return resolved ? { ...image, ...resolved } : { ...image, src: '', width: 0, height: 0, variants: [] };
    });

    const defaults = defaultColors[input.layout];
    collections.push({
      ...input,
      orientation: input.orientation ?? 'landscape',
      columns: input.columns ?? 3,
      coverImage,
      colors: {
        background: input.colors?.background ?? defaults.background,
        foreground: input.colors?.foreground ?? defaults.foreground,
      },
      images,
    });
  }

  if (errors.length > 0) {
    throw new Error(`Collection validation failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
  }

  return sortCollections(collections);
}

function readThemes(collections: Collection[], errors: string[]): Theme[] {
  const files = getThemeFiles();
  if (files.length === 0) {
    errors.push('content/themes: no theme files found');
    return [];
  }

  const collectionsBySlug = new Map(collections.map((collection) => [collection.slug, collection]));
  const seenThemeSlugs = new Map<string, string>();
  const seenOrders = new Map<number, string>();
  const referencedCollections = new Set<string>();
  const themes: Theme[] = [];

  for (const file of files) {
    const relativeFile = `content/themes/${file}`;
    const slug = themeSlugFromFile(file);
    const slugResult = themeSlugSchema.safeParse(slug);

    if (!slugResult.success) {
      errors.push(`${relativeFile}: filename: ${slugResult.error.issues[0]?.message ?? 'invalid theme slug'}`);
      continue;
    }

    if (reservedThemeSlugs.has(slug)) {
      errors.push(`${relativeFile}: filename: reserved theme slug "${slug}"`);
      continue;
    }

    const duplicateFile = seenThemeSlugs.get(slug);
    if (duplicateFile) {
      errors.push(`${relativeFile}: theme "${slug}" duplicates ${duplicateFile}`);
      continue;
    }
    seenThemeSlugs.set(slug, relativeFile);

    let source: unknown;
    try {
      source = parse(readFileSync(join(themesDirectory, file), 'utf8'));
    } catch (error) {
      errors.push(`${relativeFile}: invalid YAML: ${formatError(error)}`);
      continue;
    }

    const parsed = themeFileSchema.safeParse(source);
    if (!parsed.success) {
      errors.push(...formatSchemaError(relativeFile, parsed.error));
      continue;
    }

    const input = parsed.data;
    const duplicateOrder = seenOrders.get(input.order);
    if (duplicateOrder) {
      errors.push(`${relativeFile}: order: ${input.order} duplicates ${duplicateOrder}`);
    } else {
      seenOrders.set(input.order, relativeFile);
    }

    const seenCollections = new Set<string>();
    const themeCollections: Collection[] = [];

    for (const [index, collectionSlug] of input.collections.entries()) {
      if (seenCollections.has(collectionSlug)) {
        errors.push(`${relativeFile}: collections.${index}: duplicate collection "${collectionSlug}"`);
        continue;
      }
      seenCollections.add(collectionSlug);

      const collection = collectionsBySlug.get(collectionSlug);
      if (!collection) {
        errors.push(
          `${relativeFile}: collections.${index}: collection "${collectionSlug}" was not found in content/collections`,
        );
        continue;
      }

      referencedCollections.add(collectionSlug);
      themeCollections.push(collection);
    }

    if (input.featured !== undefined && !seenCollections.has(input.featured)) {
      errors.push(`${relativeFile}: featured: "${input.featured}" must be listed under collections`);
    }

    themes.push({
      slug,
      title: input.title ?? formatThemeTitle(slug),
      order: input.order,
      featured: input.featured,
      collections: themeCollections,
    });
  }

  for (const collection of collections) {
    if (!referencedCollections.has(collection.slug)) {
      errors.push(`content/collections/${collection.slug}.yaml: collection is not referenced by any theme in content/themes`);
    }
  }

  return themes.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

export function getThemes(): Theme[] {
  const collections = getCollections();
  const errors: string[] = [];
  const themes = readThemes(collections, errors);

  if (errors.length > 0) {
    throw new Error(`Theme validation failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
  }

  return themes;
}

export function getCollectionSummaries(themeSlug?: ThemeSlug): CollectionSummary[] {
  const collections = themeSlug
    ? (getThemes().find((theme) => theme.slug === themeSlug)?.collections ?? [])
    : getCollections();

  return collections.map((collection) => ({
    title: collection.title,
    slug: collection.slug,
    year: collection.year,
    orientation: collection.orientation,
    coverImage: collection.coverImage,
  }));
}

export function getThemeSummaries(): ThemeSummary[] {
  return getThemes().flatMap((theme) => {
    const featured =
      (theme.featured ? theme.collections.find((collection) => collection.slug === theme.featured) : undefined) ??
      theme.collections[0];

    if (!featured) {
      return [];
    }

    return [
      {
        slug: theme.slug,
        title: theme.title,
        coverImage: featured.coverImage,
      },
    ];
  });
}
