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
  theme: ThemeSlug;
  colors: CollectionColors;
  featured: boolean;
  order?: number;
  layout: CollectionLayout;
  columns: number;
  images: CollectionImage[];
}

export interface CollectionSummary {
  title: string;
  slug: string;
  year: number;
  orientation: CollectionOrientation;
  theme: ThemeSlug;
  coverImage: ResponsiveImage;
}

export interface ThemeSummary {
  slug: ThemeSlug;
  title: string;
  coverImage: ResponsiveImage;
}

const collectionsDirectory = join(process.cwd(), 'content', 'collections');
const manifestsDirectory = join(process.cwd(), 'content', 'manifests');
const siteConfigPath = join(process.cwd(), 'site.config.yaml');
const TARGET_LONG_EDGES = [600, 1600, 2400] as const;
const fingerprintedFilenamePattern = /^([0-9a-f]{12})-(600|1600|2400)\.(webp|jpg)$/;

const themeSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must use lowercase letters, numbers, and hyphens');

const reservedThemeSlugs = new Set(['collections', 'images']);

const siteConfigSchema = z.object({
  image_base_url: z.string().trim().min(1, 'must be a non-empty URL'),
  themes: z.array(themeSlugSchema).min(1, 'must include at least one theme'),
});

const hexColour = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'must be a 3-, 6-, or 8-digit hex colour');

const collectionSchema = z.object({
  schemaVersion: z.literal(1),
  title: z.string().trim().min(1),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  year: z.number().int(),
  description: z.string().trim().optional(),
  orientation: z.enum(['landscape', 'portrait']).optional(),
  cover: z.string().trim().min(1),
  theme: themeSlugSchema,
  colors: z
    .object({
      background: hexColour.optional(),
      foreground: hexColour.optional(),
    })
    .optional(),
  featured: z.boolean().optional(),
  order: z.number().int().optional(),
  layout: z.enum(['standard', 'wide', 'portrait', 'dark', 'grid']),
  columns: z.number().int().min(1).max(4).optional(),
  images: z
    .array(
      z.object({
        file: z.string().trim().min(1),
        caption: z.string().trim().optional(),
      }),
    )
    .min(1),
});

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

interface ThemeDefinition {
  slug: ThemeSlug;
  title: string;
}

interface SiteConfig {
  imageBaseUrl: string;
  themes: ThemeDefinition[];
  themeSlugs: Set<string>;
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
  return collections.sort((a, b) => {
    const aOrder = a.order ?? Number.MAX_SAFE_INTEGER;
    const bOrder = b.order ?? Number.MAX_SAFE_INTEGER;

    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }

    return b.year - a.year || a.title.localeCompare(b.title);
  });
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

  const themes: ThemeDefinition[] = [];
  const themeSlugs = new Set<string>();

  parsed.data.themes.forEach((slug, index) => {
    if (reservedThemeSlugs.has(slug)) {
      errors.push(`site.config.yaml: themes.${index}: reserved theme slug "${slug}"`);
      return;
    }
    if (themeSlugs.has(slug)) {
      errors.push(`site.config.yaml: themes.${index}: duplicate theme "${slug}"`);
      return;
    }
    themeSlugs.add(slug);
    themes.push({ slug, title: formatThemeTitle(slug) });
  });

  if (themes.length !== parsed.data.themes.length) {
    return undefined;
  }

  return {
    imageBaseUrl: raw.replace(/\/+$/, ''),
    themes,
    themeSlugs,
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
    if (!siteConfig.themeSlugs.has(input.theme)) {
      errors.push(`${file}: theme "${input.theme}" is not defined in site.config.yaml`);
      continue;
    }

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
      featured: input.featured ?? false,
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

export function getCollectionSummaries(theme?: ThemeSlug): CollectionSummary[] {
  return getCollections()
    .filter((collection) => !theme || collection.theme === theme)
    .map((collection) => ({
      title: collection.title,
      slug: collection.slug,
      year: collection.year,
      orientation: collection.orientation,
      theme: collection.theme,
      coverImage: collection.coverImage,
    }));
}

export function getThemeSummaries(): ThemeSummary[] {
  const siteConfig = readRequiredSiteConfig();
  const collections = getCollections();

  return siteConfig.themes.flatMap((theme) => {
    const themeCollections = collections.filter((collection) => collection.theme === theme.slug);
    if (themeCollections.length === 0) {
      return [];
    }

    const featured = themeCollections.find((collection) => collection.featured) ?? themeCollections[0];
    return [
      {
        slug: theme.slug,
        title: theme.title,
        coverImage: featured.coverImage,
      },
    ];
  });
}
