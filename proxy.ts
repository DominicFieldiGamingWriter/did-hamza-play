import { get } from "@vercel/global-config";
import { NextResponse, type NextRequest } from "next/server";

const MAINTENANCE_CONFIG_KEY = "hamzaMaintenance";

const CLUB_FRIENDLY_MATCH_SLUGS = new Set([
  "2026-08-01-vfl-bochum-1848-vs-sheffield-united-219548",
  "2026-07-25-rotherham-united-vs-sheffield-united-219351",
  "2026-07-21-sheffield-united-vs-huddersfield-town-219228",
  "2026-07-17-levante-ud-vs-sheffield-united-218932",
  "2026-07-11-chesterfield-vs-sheffield-united-216750",
  "2026-07-04-fc-halifax-town-vs-sheffield-united-217141"
]);

function shouldBypassMaintenance(pathname: string) {
  const lastSegment = pathname.split("/").pop() ?? "";
  const isPublicFile = lastSegment.includes(".");

  return (
    pathname === "/maintenance" ||
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    isPublicFile
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const matchSlug = pathname.startsWith("/matches/") ? pathname.slice("/matches/".length) : "";
  if (matchSlug && CLUB_FRIENDLY_MATCH_SLUGS.has(matchSlug)) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/matches";
    destination.search = "";
    return NextResponse.redirect(destination, 301);
  }

  if (shouldBypassMaintenance(pathname)) {
    return NextResponse.next();
  }

  try {
    const enabled = await get(MAINTENANCE_CONFIG_KEY);

    if (enabled === true) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/maintenance";
      destination.search = "";
      return NextResponse.rewrite(destination);
    }
  } catch (error) {
    // Fail open if Global Config is temporarily unavailable.
    console.error("[maintenance-mode] Could not read site status:", error);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Page routes only. Skip API, Next static/image, and files with extensions.
    // /api is excluded because this proxy does not authenticate, set CORS, or
    // otherwise serve /api/troy-match-data or /api/admin/bsd-usage-ingest.
    "/((?!api(?:/|$)|_next/static|_next/image|.*\\..*).*)"
  ]
};
