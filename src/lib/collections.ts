import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { parse } from 'yaml';
import { z } from 'astro/zod';

export type CollectionLayout = 'standard' | 'wide' | 'portrait' | 'dark';
export type CollectionOrientation = 'landscape' | 'portrait';

export interface CollectionTheme {
  background: string;
  foreground: string;
}

export interface CollectionImage {
  file: string;
  caption?: string;
  src: string;
}

export interface Collection {
  schemaVersion: 1;
  title: string;
  slug: string;
  year: number;
  description?: string;
  orientation: CollectionOrientation;
  cover: string;
  coverUrl: string;
  theme: CollectionTheme;
  layout: CollectionLayout;
  images: CollectionImage[];
}

export interface CollectionSummary {
  title: string;
  slug: string;
  year: number;
  orientation: CollectionOrientation;
  coverUrl: string;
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
  theme: z
    .object({
      background: hexColour.optional(),
      foreground: hexColour.optional(),
    })
    .optional(),
  layout: z.enum(['standard', 'wide', 'portrait', 'dark']),
  images: z
    .array(
      z.object({
        file: z.string().trim().min(1),
        caption: z.string().trim().optional(),
      }),
    )
    .min(1),
});

const defaultThemes: Record<CollectionLayout, CollectionTheme> = {
  standard: { background: '#F3F1EB', foreground: '#292929' },
  wide: { background: '#F3F1EB', foreground: '#292929' },
  portrait: { background: '#F3F1EB', foreground: '#292929' },
  dark: { background: '#171717', foreground: '#F3F1EB' },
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
  const url = value.startsWith('/') ? value : `/images/${slug}/${value}`;
  const filePath = resolve(publicRoot, `.${url}`);

  if (filePath !== publicRoot && !filePath.startsWith(`${publicRoot}${sep}`)) {
    throw new Error(`asset path escapes public/: ${url}`);
  }

  return { filePath, url };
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

    let cover: ResolvedAsset | undefined;
    try {
      cover = resolveAsset(input.slug, input.cover);
      if (!isFile(cover.filePath)) {
        errors.push(`${file}: cover image not found: ${cover.url}`);
      }
    } catch (error) {
      errors.push(`${file}: cover: ${formatError(error)}`);
    }

    const images = input.images.map((image, index) => {
      try {
        const asset = resolveAsset(input.slug, image.file);
        if (!isFile(asset.filePath)) {
          errors.push(`${file}: images[${index}].file: image not found: ${asset.url}`);
        }
        return { ...image, src: asset.url };
      } catch (error) {
        errors.push(`${file}: images[${index}].file: ${formatError(error)}`);
        return { ...image, src: '' };
      }
    });

    const defaults = defaultThemes[input.layout];
    collections.push({
      ...input,
      orientation: input.orientation ?? 'landscape',
      coverUrl: cover?.url ?? '',
      theme: {
        background: input.theme?.background ?? defaults.background,
        foreground: input.theme?.foreground ?? defaults.foreground,
      },
      images,
    });
  }

  if (errors.length > 0) {
    throw new Error(`Collection validation failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
  }

  return sortCollections(collections);
}

export function getCollectionSummaries(): CollectionSummary[] {
  return getCollections().map((collection) => ({
    title: collection.title,
    slug: collection.slug,
    year: collection.year,
    orientation: collection.orientation,
    coverUrl: collection.coverUrl,
  }));
}
