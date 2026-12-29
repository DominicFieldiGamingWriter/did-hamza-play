import type { MetadataRoute } from "next";
import { getPlayerPageFreshness, getPublishedMatches } from "../lib/match-archive";
import {
  absoluteUrl,
  latestTimestamp,
  PUBLIC_STATIC_PATHS,
  STATIC_PAGE_LAST_MODIFIED
} from "../lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let matches: Awaited<ReturnType<typeof getPublishedMatches>> = [];
  try {
    matches = await getPublishedMatches();
  } catch (error) {
    console.error("Sitemap match lookup failed:", error);
  }

  let pageFreshness = {
    updatedAt: null as string | null,
    lastFullRefreshAt: null as string | null,
    lastFixtureDiscoveryAt: null as string | null
  };
  try {
    pageFreshness = await getPlayerPageFreshness();
  } catch (error) {
    console.error("Sitemap player page freshness lookup failed:", error);
  }

  const latestMatchAt = matches[0]?.kickoffAt ?? null;
  const dataUpdatedAt = latestTimestamp([
    pageFreshness.updatedAt,
    pageFreshness.lastFullRefreshAt,
    pageFreshness.lastFixtureDiscoveryAt,
    latestMatchAt
  ]);

  const staticEntries: MetadataRoute.Sitemap = PUBLIC_STATIC_PATHS.map((path) => {
    const lastModified =
      path === "/" || path === "/matches" || path === "/stats"
        ? dataUpdatedAt ?? latestTimestamp([STATIC_PAGE_LAST_MODIFIED[path]])
        : latestTimestamp([STATIC_PAGE_LAST_MODIFIED[path]]);

    return {
      url: absoluteUrl(path),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: path === "/" ? "hourly" : "daily",
      priority: path === "/" ? 1 : 0.7
    };
  });

  const matchEntries: MetadataRoute.Sitemap = matches.map((match) => ({
    url: absoluteUrl(`/matches/${match.slug}`),
    lastModified: match.kickoffAt,
    changeFrequency: "weekly",
    priority: 0.6
  }));

  return [...staticEntries, ...matchEntries];
}
