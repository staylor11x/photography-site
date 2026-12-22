import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import {
  collectionSchema,
  manifestSchema,
  siteConfigSchema,
  themeFileSchema,
} from './lib/content-schemas';

export const collections = {
  photoCollections: defineCollection({
    loader: glob({
      pattern: '*.{yaml,yml}',
      base: './content/collections',
      generateId: ({ entry }) => entry,
    }),
    schema: collectionSchema,
  }),
  themes: defineCollection({
    loader: glob({
      pattern: '*.{yaml,yml}',
      base: './content/themes',
      generateId: ({ entry }) => entry,
    }),
    schema: themeFileSchema,
  }),
  imageManifests: defineCollection({
    loader: glob({
      pattern: '*.json',
      base: './content/manifests',
      generateId: ({ entry }) => entry,
    }),
    schema: manifestSchema,
  }),
  siteConfig: defineCollection({
    loader: glob({
      pattern: 'site.config.yaml',
      base: '.',
      generateId: () => 'site.config.yaml',
    }),
    schema: siteConfigSchema,
  }),
};
