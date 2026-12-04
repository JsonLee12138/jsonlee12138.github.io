import { glob } from "astro/loaders";
import { defineCollection } from "astro:content";
import { essayFrontmatterSchema, weeklyFrontmatterSchema } from "./lib/editorial";
import { productFrontmatterSchema } from "./lib/products";

const products = defineCollection({
  loader: glob({
    pattern: "**/*.mdx",
    base: "./src/content/products",
    generateId: ({ entry }) => entry.replace(/\.mdx?$/i, ""),
  }),
  schema: productFrontmatterSchema,
});

const weekly = defineCollection({
  loader: glob({
    pattern: "**/*.mdx",
    base: "./src/content/weekly",
    generateId: ({ entry }) => entry.replace(/\.mdx?$/i, ""),
  }),
  schema: weeklyFrontmatterSchema,
});

const essays = defineCollection({
  loader: glob({
    pattern: "**/*.mdx",
    base: "./src/content/essays",
    generateId: ({ entry }) => entry.replace(/\.mdx?$/i, ""),
  }),
  schema: essayFrontmatterSchema,
});

export const collections = {
  products,
  weekly,
  essays,
};
