import { glob } from "astro/loaders";
import { defineCollection } from "astro:content";
import { productFrontmatterSchema } from "./lib/products";

const products = defineCollection({
  loader: glob({
    pattern: "**/*.mdx",
    base: "./src/content/products",
    generateId: ({ entry }) => entry.replace(/\.mdx?$/i, ""),
  }),
  schema: productFrontmatterSchema,
});

export const collections = {
  products,
};
