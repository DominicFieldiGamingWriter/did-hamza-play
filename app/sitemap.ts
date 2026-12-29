import type { MetadataRoute } from "next";
import { getPublishedMatches } from "../lib/match-archive";
import { absoluteUrl, PUBLIC_STATIC_PATHS } from "../lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticEntries: MetadataRoute.Sitemap = PUBLIC_STATIC_PATHS.map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: path === "/" ? "hourly" : "daily",
    priority: path === "/" ? 1 : 0.7
  }));

  let matchEntries: MetadataRoute.Sitemap = [];
  try {
    const matches = await getPublishedMatches();
    matchEntries = matches.map((match) => ({
      url: absoluteUrl(`/matches/${match.slug}`),
      lastModified: match.kickoffAt,
      changeFrequency: "weekly",
      priority: 0.6
    }));
  } catch (error) {
    console.error("Sitemap match lookup failed:", error);
  }

  return [...staticEntries, ...matchEntries];
}
