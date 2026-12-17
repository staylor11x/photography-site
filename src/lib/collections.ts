import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { parse } from 'yaml';
import { z } from 'astro/zod';
import { withBase } from './url';

export type CollectionLayout = 'standard' | 'wide' | 'portrait' | 'dark' | 'grid';
export type CollectionOrientation = 'landscape' | 'portrait';
export type ThemeSlug = 'abstract' | 'travel';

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
const publicDirectory = join(process.cwd(), 'public');
const publicRoot = resolve(publicDirectory);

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
  theme: z.enum(['abstract', 'travel']),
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

const defaultColors: Record<CollectionLayout, CollectionColors> = {
  standard: { background: '#F3F1EB', foreground: '#292929' },
  wide: { background: '#F3F1EB', foreground: '#292929' },
  portrait: { background: '#F3F1EB', foreground: '#292929' },
  dark: { background: '#171717', foreground: '#F3F1EB' },
  grid: { background: '#F3F1EB', foreground: '#292929' },
};

interface ResolvedAsset {
  filePath: string;
  url: string;
}

function getCollectionFiles(): string[] {
  return readdirSync(collectionsDirectory)
    .filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'))
    .sort();
}

function isFile(filePath: string): boolean {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function resolveAsset(slug: string, value: string): ResolvedAsset {
  const assetPath = value.startsWith('/') ? value : `/images/${slug}/${value}`;
  const filePath = resolve(publicRoot, `.${assetPath}`);

  if (filePath !== publicRoot && !filePath.startsWith(`${publicRoot}${sep}`)) {
    throw new Error(`asset path escapes public/: ${assetPath}`);
  }

  return { filePath, url: withBase(assetPath) };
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

function readManifest(slug: string, collectionFile: string, errors: string[]): ImageManifest | undefined {
  const manifest = resolveAsset(slug, 'manifest.json');
  const manifestFile = manifest.url;
  const manifestPath = manifest.filePath;

  if (!isFile(manifestPath)) {
    errors.push(`${collectionFile}: image manifest not found: ${manifestFile}`);
    return undefined;
  }

  let source: unknown;
  try {
    source = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    errors.push(`${collectionFile}: invalid image manifest: ${formatError(error)}`);
    return undefined;
  }

  const parsed = manifestSchema.safeParse(source);
  if (!parsed.success) {
    errors.push(...formatSchemaError(manifestFile, parsed.error));
    return undefined;
  }

  if (parsed.data.collection !== slug) {
    errors.push(`${collectionFile}: image manifest collection must be "${slug}"`);
  }

  return parsed.data;
}

function resolveManifestImage(
  collectionFile: string,
  slug: string,
  manifest: ImageManifest,
  file: string,
  field: string,
  errors: string[],
): ResponsiveImage | undefined {
  const entry = manifest.images[file];
  if (!entry) {
    errors.push(`${collectionFile}: ${field}: image not found in manifest: ${file}`);
    return undefined;
  }

  const variants: ResponsiveImageVariant[] = [];
  for (const variant of entry.variants) {
    try {
      const webp = resolveAsset(slug, variant.webp);
      const jpg = resolveAsset(slug, variant.jpg);
      if (!isFile(webp.filePath)) {
        errors.push(`${collectionFile}: ${field}: missing WebP variant: ${webp.url}`);
      }
      if (!isFile(jpg.filePath)) {
        errors.push(`${collectionFile}: ${field}: missing JPEG variant: ${jpg.url}`);
      }
      variants.push({
        width: variant.width,
        height: variant.height,
        webpUrl: webp.url,
        jpgUrl: jpg.url,
      });
    } catch (error) {
      errors.push(`${collectionFile}: ${field}: ${formatError(error)}`);
    }
  }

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
      resolveManifestImage(file, input.slug, manifest, input.cover, 'cover', errors) ?? {
        file: input.cover,
        src: '',
        width: 0,
        height: 0,
        variants: [],
      };

    const images = input.images.map((image, index) => {
      const resolved = resolveManifestImage(
        file,
        input.slug,
        manifest,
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

const themeOrder: ThemeSlug[] = ['abstract', 'travel'];
const themeTitles: Record<ThemeSlug, string> = {
  abstract: 'Abstract',
  travel: 'Travel',
};

export function getThemeSummaries(): ThemeSummary[] {
  const collections = getCollections();

  return themeOrder.flatMap((slug) => {
    const themeCollections = collections.filter((collection) => collection.theme === slug);
    if (themeCollections.length === 0) {
      return [];
    }

    const featured = themeCollections.find((collection) => collection.featured) ?? themeCollections[0];
    return [
      {
        slug,
        title: themeTitles[slug],
        coverImage: featured.coverImage,
      },
    ];
  });
}
