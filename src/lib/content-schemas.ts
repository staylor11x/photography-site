import { z } from 'astro/zod';

export const themeSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must use lowercase letters, numbers, and hyphens');

export const reservedThemeSlugs = new Set(['collections', 'images']);

export const siteConfigSchema = z
  .object({
    image_base_url: z.string().trim().min(1, 'must be a non-empty URL'),
  })
  .strict();

const hexColour = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'must be a 3-, 6-, or 8-digit hex colour');

export const imageSizeSchema = z.enum(['xs', 's', 'm', 'l', 'xl']);

export const collectionSchema = z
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
          size: imageSizeSchema.optional(),
        }),
      )
      .min(1),
  })
  .strict();

export const themeFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    title: z.string().trim().min(1).optional(),
    order: z.number().int(),
    featured: themeSlugSchema.optional(),
    collections: z.array(themeSlugSchema).min(1),
  })
  .strict();

export const manifestVariantSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  webp: z.string().trim().min(1),
  jpg: z.string().trim().min(1),
});

export const manifestImageSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  variants: z.array(manifestVariantSchema).min(1),
});

export const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  collection: z.string().trim().min(1),
  images: z.record(z.string(), manifestImageSchema),
});

export type CollectionInput = z.infer<typeof collectionSchema>;
export type ThemeFileInput = z.infer<typeof themeFileSchema>;
export type ImageManifest = z.infer<typeof manifestSchema>;
export type SiteConfigInput = z.infer<typeof siteConfigSchema>;
export type ImageSize = z.infer<typeof imageSizeSchema>;
