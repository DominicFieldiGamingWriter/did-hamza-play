export const CANONICAL_SITE_URL = "https://www.didhamzaplay.com";
export const SITE_NAME = "Did Hamza Play";
export const PLAYER_NAME = "Hamza Choudhury";
export const PLAYER_FULL_NAME = "Hamza Dewan Choudhury";
export const OG_IMAGE_PATH = "/og-share.jpg";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

export function getSiteUrl(): string {
  const raw = process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  try {
    const url = new URL(raw);
    if (url.hostname === "www.didhamzaplay.com" || url.hostname === "didhamzaplay.com") {
      return CANONICAL_SITE_URL;
    }
  } catch {
    // Ignore invalid SITE_URL values and keep the public domain.
  }
  return CANONICAL_SITE_URL;
}

export function absoluteUrl(path = "/"): string {
  const siteUrl = getSiteUrl();
  if (!path || path === "/") return siteUrl;
  return `${siteUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

export const DEFAULT_TITLE = "Did Hamza Play? Hamza Choudhury minutes and stats today";
export const DEFAULT_DESCRIPTION =
  "Did Hamza Choudhury play today? Check whether Hamza started, came off the bench, or missed the match, plus minutes, goals, assists and cards for club and Bangladesh.";

export function ogImages(alt = "Did Hamza Play? Hamza Choudhury match tracker") {
  return [
    {
      url: OG_IMAGE_PATH,
      width: OG_IMAGE_WIDTH,
      height: OG_IMAGE_HEIGHT,
      alt
    }
  ];
}

export const PUBLIC_STATIC_PATHS = [
  "/",
  "/matches",
  "/stats",
  "/faq",
  "/about",
  "/privacy"
] as const;
