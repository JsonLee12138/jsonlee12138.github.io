import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { buildRssFeedForRoute, createRssResponse } from "../../../lib/editorial";

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
  const [weeklyEntries, essayEntries] = await Promise.all([
    getCollection("weekly"),
    getCollection("essays"),
  ]);

  return createRssResponse(
    buildRssFeedForRoute({
      route: "zh-weekly",
      siteUrl: site?.toString(),
      weeklyEntries,
      essayEntries,
    }),
  );
};
