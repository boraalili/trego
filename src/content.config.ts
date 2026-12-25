import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { CATEGORIES } from './config';

const categoryIds = CATEGORIES.map((c) => c.id) as [string, ...string[]];

const articles = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/articles' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      summary: z.string(),
      category: z.enum(categoryIds),
      lang: z.enum(['sq', 'mk', 'en']).default('sq'),
      image: image(),
      imageCaption: z.string().optional().nullable(),
      author: z.string().default('Bashkim Alili'),
      date: z.coerce.date(),
      featured: z.boolean().default(false),
      draft: z.boolean().default(false),
      sample: z.boolean().default(false),
      // Set on automatic translations (see scripts/translate.mjs)
      translationOf: z.string().optional(),
      translatedFrom: z.enum(['sq', 'mk', 'en']).optional(),
      sourceHash: z.string().optional(),
    }),
});

const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    lang: z.enum(['sq', 'mk', 'en']),
    page: z.enum(['about', 'contact']),
  }),
});

export const collections = { articles, pages };
