import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

export type CollectionOrientation = 'landscape' | 'portrait';

export interface CollectionSummary {
  title: string;
  slug: string;
  year: number;
  orientation: CollectionOrientation;
  coverUrl: string;
}

const collectionsDirectory = join(process.cwd(), 'content', 'collections');

export function getCollections(): CollectionSummary[] {
  return readdirSync(collectionsDirectory)
    .filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'))
    .map((file) => {
      const source = readFileSync(join(collectionsDirectory, file), 'utf8');
      const collection = parse(source) as Record<string, unknown>;
      const slug = String(collection.slug ?? '');
      const cover = String(collection.cover ?? '');

      if (!slug || !cover) {
        throw new Error(`Collection ${file} is missing a slug or cover image.`);
      }

      return {
        title: String(collection.title ?? file.replace(/\.ya?ml$/, '')),
        slug,
        year: Number(collection.year ?? 0),
        orientation: collection.orientation === 'portrait' ? 'portrait' : 'landscape',
        coverUrl: cover.startsWith('/') ? cover : `/images/${slug}/${cover}`,
      };
    })
    .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}
