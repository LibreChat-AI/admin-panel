import { z } from 'zod';
import { interfaceSchema, configSchema as publishedConfigSchema } from 'librechat-data-provider';

/** The agent categories of the Agent Marketplace and the Agent Builder. */
export const AGENT_CATEGORIES_PATH = 'interface.marketplace.categories';

/** The admin's own categories, listed after LibreChat's built-in ones. */
export const AGENT_CATEGORY_LIST_PATH = `${AGENT_CATEGORIES_PATH}.list`;

/** Values LibreChat keeps for itself, in any letter case: marketplace tabs, routes and path segments. */
const RESERVED_AGENT_CATEGORIES: ReadonlySet<string> = new Set([
  'all',
  'promoted',
  'review',
  'v2',
  '.',
  '..',
]);

/**
 * Copy of LibreChat's `agentCategoriesSchema`, which the published
 * `librechat-data-provider` does not have yet. Remove it, and import
 * `configSchema` from the package again, once a published version has
 * `interface.marketplace.categories`.
 */
const agentCategoriesSchema = z.object({
  enableDefaultCategories: z.boolean().optional(),
  list: z
    .array(
      z.object({
        value: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .refine((value) => !RESERVED_AGENT_CATEGORIES.has(value.toLowerCase()), {
            message: 'This category value is reserved',
            params: { reason: 'reserved_category' },
          }),
        label: z.string().trim().max(64).optional(),
        description: z.string().trim().max(256).optional(),
      }),
    )
    .max(100)
    .optional(),
});

const interfaceObject = interfaceSchema.unwrap();
const marketplaceSchema = interfaceObject.shape.marketplace
  .unwrap()
  .extend({ categories: agentCategoriesSchema.optional() })
  .optional();

/** LibreChat's config schema as the panel edits it: the published one with the agent categories. */
export const configSchema = publishedConfigSchema.extend({
  interface: interfaceObject
    .extend({ marketplace: marketplaceSchema })
    .prefault(interfaceSchema.def.defaultValue),
});
