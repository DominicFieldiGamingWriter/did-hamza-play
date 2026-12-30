import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url);

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      walk(path, files);
    } else if (path.endsWith(".tsx") || path.endsWith(".ts")) {
      files.push(path);
    }
  }
  return files;
}

function documentTitleAssignments(source) {
  const titles = [];
  const metadataBlocks = source.matchAll(/export const metadata: Metadata = \{([\s\S]*?)\n\};/g);
  for (const block of metadataBlocks) {
    const titleMatch = block[1].match(/^\s*title:\s*(.+)$/m);
    if (titleMatch) titles.push(titleMatch[1].trim().replace(/,$/, ""));
  }
  return titles;
}

test("apple touch icons are the approved 180x180 Hamza files", () => {
  const source = readFileSync(new URL("app/apple-icon.png", ROOT));
  const conventional = readFileSync(new URL("public/apple-touch-icon.png", ROOT));
  assert.equal(source.equals(conventional), true);
  assert.equal(source[0], 0x89);
  assert.equal(source.toString("ascii", 1, 4), "PNG");
  assert.equal(source.readUInt32BE(16), 180);
  assert.equal(source.readUInt32BE(20), 180);
});

function jpegSize(bytes) {
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7)
      };
    }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return null;
}

test("Open Graph share card is the single 1200x630 Hamza image", () => {
  const bytes = readFileSync(new URL("public/og-share.jpg", ROOT));
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
  assert.deepEqual(jpegSize(bytes), { width: 1200, height: 630 });
  const site = readFileSync(new URL("lib/site.ts", ROOT), "utf8");
  assert.match(site, /OG_IMAGE_PATH = "\/og-share.jpg"/);
  assert.match(site, /OG_IMAGE_WIDTH = 1200/);
  assert.match(site, /OG_IMAGE_HEIGHT = 630/);
});

test("app/favicon.ico is a multi-size ICO", () => {
  const bytes = readFileSync(new URL("app/favicon.ico", ROOT));
  assert.equal(bytes[0], 0);
  assert.equal(bytes[1], 0);
  assert.equal(bytes[2], 1);
  assert.equal(bytes[3], 0);
  const count = bytes[4] | (bytes[5] << 8);
  assert.ok(count >= 2, `expected multiple icon sizes, got ${count}`);
});

test("document titles that already include the site name skip the layout template", () => {
  const files = walk(new URL("app", ROOT).pathname);
  const offenders = [];

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const assignment of documentTitleAssignments(source)) {
      const usesAbsolute = assignment.includes("absolute:");
      const literal = assignment.match(/["'`]([^"'`]+)["'`]/);
      if (!literal) continue;
      if (/Did Hamza Play\??/.test(literal[1]) && !usesAbsolute) {
        offenders.push(`${file}: ${literal[1]}`);
      }
    }
  }

  assert.deepEqual(offenders, []);
});

test("homepage document title stays the short static question", () => {
  const source = readFileSync(new URL("app/page.tsx", ROOT), "utf8");
  assert.match(source, /title:\s*\{\s*absolute:\s*"Did Hamza Choudhury play\?"\s*\}/);
});

test("hub page titles stay unchanged", () => {
  const expected = {
    "app/matches/page.tsx": "Hamza Choudhury Matches & Results | Did Hamza Play?",
    "app/stats/page.tsx": "Hamza Choudhury Stats & Minutes | Did Hamza Play?",
    "app/faq/page.tsx": "Hamza Choudhury FAQ | Did Hamza Play?",
    "app/about/page.tsx": "About Hamza Choudhury | Did Hamza Play?",
    "app/privacy/page.tsx": "Privacy Policy | Did Hamza Play?"
  };
  for (const [file, title] of Object.entries(expected)) {
    const source = readFileSync(new URL(file, ROOT), "utf8");
    assert.match(source, new RegExp(`title:\\s*\\{\\s*absolute:\\s*"${title.replace(/[?]/g, "\\?")}"\\s*\\}`));
  }
});

test("homepage keeps BetWinner affiliate links and does not restore the removed match CTA", () => {
  const source = readFileSync(new URL("app/page.tsx", ROOT), "utf8");
  assert.match(source, /https:\/\/bw-prm\.com\/ipl-2026-lite\/\?p=%2Fregistration%2F&s1=didhamzaplay&s2=hamza-bet-button&id=3tra/);
  assert.doesNotMatch(source, /Open the permanent page for this match/);
  assert.match(source, /\/matches\/\$\{latestMatchPage\.slug\}/);
  assert.doesNotMatch(source, /Recent form/);
  assert.match(source, /Dhaka time/);
  assert.doesNotMatch(source, / BST/);
  assert.match(source, /url:\s*CANONICAL_HOME_URL/);
});

test("next-match odds chips keep 8px inner padding and readable labels at every width", () => {
  const css = readFileSync(new URL("app/mockup/mockup.module.css", ROOT), "utf8");
  assert.match(css, /\.oddsGrid \{[^}]*min-width:0;/);
  assert.match(css, /\.odd \{[^}]*min-width:0;/);
  assert.match(css, /\.odd span \{ color:#52647b; font-size:10px;/);
  assert.match(css, /\.nextMatchExtraMarket \.odd span \{\s*font-size:10px;/);
  assert.match(css, /@media \(max-width:760px\) \{[\s\S]*\.nextMatchPanel \.oddsWrap \.odd \{[\s\S]*padding:8px;/);
  assert.match(css, /\.nextMatchExtraMarket \.odd \{ padding:8px; \}/);
  assert.match(css, /@media \(max-width:480px\) \{[\s\S]*flex-direction:column;/);
  assert.doesNotMatch(css, /\.odd span \{ color:#74839a;/);
});

test("homepage always shows next-match player odds and drops Asian Handicap and Draw No Bet", () => {
  const source = readFileSync(new URL("app/page.tsx", ROOT), "utf8");
  const css = readFileSync(new URL("app/mockup/mockup.module.css", ROOT), "utf8");
  assert.match(source, /Next Match – Player Specials/);
  assert.doesNotMatch(source, /Next-Match Player Odds/);
  assert.doesNotMatch(source, /playerOddsKicker/);
  assert.doesNotMatch(css, /\.playerOddsKicker/);
  assert.match(source, /homepagePlayerOddsSubtitle\(fixtureName\)/);
  assert.match(source, /Bet on Hamza player markets/);
  assert.match(source, /<CtaArrow \/>/);
  assert.doesNotMatch(source, /Bet on Hamza player markets →/);
  assert.doesNotMatch(source, /Aggregated decimal odds/);
  assert.doesNotMatch(css, /\.playerOddsNote/);
  assert.match(source, /player_status\?\.player_odds/);
  assert.match(source, /<PlayerOddsCard/);
  assert.doesNotMatch(source, /ASIAN HANDICAP/);
  assert.doesNotMatch(source, /DRAW NO BET/);
  assert.doesNotMatch(source, /Hidden automatically/);
  assert.match(css, /\.playerOddsGrid/);
  assert.match(css, /repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /#f42a41/);
  assert.match(css, /tabular-nums/);
});

test("site footers include page navigation below the copyright without self-linking", () => {
  const home = readFileSync(new URL("app/page.tsx", ROOT), "utf8");
  const shell = readFileSync(new URL("app/components/seo-shell.tsx", ROOT), "utf8");
  const footer = readFileSync(new URL("app/components/site-footer.tsx", ROOT), "utf8");
  const footerNav = readFileSync(new URL("app/components/site-footer-nav.tsx", ROOT), "utf8");
  const matchPage = readFileSync(new URL("app/matches/[slug]/page.tsx", ROOT), "utf8");
  assert.match(home, /<SiteFooter current="\/" \/>/);
  assert.match(shell, /<SiteFooter[\s\S]*current=\{footerCurrent \?\? current\}/);
  assert.match(footer, /Copyright © \{new Date\(\)\.getFullYear\(\)\} Did Hamza Play\. All rights reserved\.[\s\S]*<SiteFooterNav/);
  assert.match(footerNav, /link\.href === "\/" \|\| link\.href !== current/);
  assert.match(footerNav, /window\.scrollTo\(\{\s*top:\s*0/);
  assert.match(matchPage, /footerCurrent=\{`\/matches\/\$\{match\.slug\}`\}/);
});

test("homepage and subpages share the same left-aligned footer layout and content", () => {
  const home = readFileSync(new URL("app/page.tsx", ROOT), "utf8");
  const shell = readFileSync(new URL("app/components/seo-shell.tsx", ROOT), "utf8");
  const footer = readFileSync(new URL("app/components/site-footer.tsx", ROOT), "utf8");
  const footerCss = readFileSync(new URL("app/components/site-footer.module.css", ROOT), "utf8");
  const seoCss = readFileSync(new URL("app/seo.module.css", ROOT), "utf8");
  const mockupCss = readFileSync(new URL("app/mockup/mockup.module.css", ROOT), "utf8");

  assert.match(home, /import SiteFooter from "\.\/components\/site-footer"/);
  assert.match(shell, /import SiteFooter from "\.\/site-footer"/);
  assert.doesNotMatch(home, /Follow on Facebook/);
  assert.doesNotMatch(shell, /Follow on Facebook/);
  assert.doesNotMatch(shell, /Hamza Choudhury appearances, minutes and match stats/);
  assert.match(footer, /Follow on Facebook/);
  assert.match(footer, /Do not attempt to bet unless gambling is legal in your jurisdiction and you are of legal age\. Gamble responsibly\./);
  assert.match(footer, /All rights reserved\./);
  assert.match(footer, /Copyright © \{new Date\(\)\.getFullYear\(\)\} Did Hamza Play\. All rights reserved\.[\s\S]*<SiteFooterNav/);
  assert.match(footerCss, /\.footerBottom \{[\s\S]*text-align:\s*left;/);
  assert.match(footerCss, /\.footerNav \{[\s\S]*justify-content:\s*flex-start;/);
  assert.doesNotMatch(footerCss, /justify-content:\s*center/);
  assert.doesNotMatch(seoCss, /justify-content:\s*center/);
  assert.doesNotMatch(seoCss, /\.footerNav/);
  assert.doesNotMatch(mockupCss, /\.footerNav/);
});

test("FAQ page omits the removed match-data question from copy and structured data", () => {
  const faq = readFileSync(new URL("lib/faq.ts", ROOT), "utf8");
  const page = readFileSync(new URL("app/faq/page.tsx", ROOT), "utf8");
  assert.doesNotMatch(faq, /Where does the match data come from\?/);
  assert.doesNotMatch(faq, /BSD football API/);
  assert.match(page, /FAQ_ITEMS\.map/);
  assert.match(page, /FAQPage/);
});

test("site page buttons use the short Season and About labels", () => {
  const nav = readFileSync(new URL("app/components/site-nav.tsx", ROOT), "utf8");
  assert.match(nav, /\{ href: "\/stats", label: "Season" \}/);
  assert.match(nav, /\{ href: "\/about", label: "About" \}/);
  assert.doesNotMatch(nav, /Season stats/);
  assert.doesNotMatch(nav, /About Hamza/);
});

test("top nav omits Home while the footer still includes it", () => {
  const nav = readFileSync(new URL("app/components/site-nav.tsx", ROOT), "utf8");
  const footerNav = readFileSync(new URL("app/components/site-footer-nav.tsx", ROOT), "utf8");
  assert.match(nav, /SITE_TOP_NAV_LINKS = SITE_NAV_LINKS\.filter\(\(link\) => link\.href !== "\/"\)/);
  assert.match(nav, /SITE_TOP_NAV_LINKS\.map/);
  assert.match(footerNav, /SITE_NAV_LINKS\.filter/);
  assert.match(footerNav, /link\.href === "\/"/);
});

test("sitemap hub lastmod does not stamp the current request time", () => {
  const source = readFileSync(new URL("app/sitemap.ts", ROOT), "utf8");
  assert.doesNotMatch(source, /new Date\(\)/);
  assert.match(source, /STATIC_PAGE_LAST_MODIFIED/);
  assert.match(source, /getPlayerPageFreshness/);
});

test("match pages expose breadcrumbs, previous next links, and descriptive headings", () => {
  const source = readFileSync(new URL("app/matches/[slug]/page.tsx", ROOT), "utf8");
  assert.match(source, /BreadcrumbList/);
  assert.match(source, /Previous match/);
  assert.match(source, /Next match/);
  assert.match(source, /matchPageHeading/);
});

test("404 pages keep only noindex and do not canonicalise to the homepage", () => {
  const source = readFileSync(new URL("app/not-found.tsx", ROOT), "utf8");
  const layout = readFileSync(new URL("app/layout.tsx", ROOT), "utf8");
  assert.match(source, /index:\s*false/);
  assert.doesNotMatch(source, /index,\s*follow/);
  assert.match(source, /canonical:\s*null/);
  assert.doesNotMatch(layout, /canonical:\s*"\/"/);
});

test("CTA buttons share the player-markets trailing arrow and nav or footer links do not", () => {
  const home = readFileSync(new URL("app/page.tsx", ROOT), "utf8");
  const arrow = readFileSync(new URL("app/components/cta-arrow.tsx", ROOT), "utf8");
  const nav = readFileSync(new URL("app/components/site-nav.tsx", ROOT), "utf8");
  const footer = readFileSync(new URL("app/components/site-footer.tsx", ROOT), "utf8");
  const footerNav = readFileSync(new URL("app/components/site-footer-nav.tsx", ROOT), "utf8");
  const share = readFileSync(new URL("app/share-widget.tsx", ROOT), "utf8");
  const matches = readFileSync(new URL("app/matches/page.tsx", ROOT), "utf8");
  const matchPage = readFileSync(new URL("app/matches/[slug]/page.tsx", ROOT), "utf8");

  assert.match(arrow, /→/);
  assert.match(home, /import CtaArrow from "\.\/components\/cta-arrow"/);
  assert.match(home, /Bet on Hamza&apos;s current match<CtaArrow \/>/);
  assert.match(home, /Bet on Hamza&apos;s next match<CtaArrow \/>/);
  assert.match(home, /Bet on Hamza player markets<CtaArrow \/>/);
  assert.equal((home.match(/Bet on Hamza player markets →/g) ?? []).length, 0);
  assert.doesNotMatch(home, /\{price\}[\s\S]{0,40}<CtaArrow \/>/);
  assert.doesNotMatch(home, /\{tile\.price\}[\s\S]{0,40}<CtaArrow \/>/);
  assert.doesNotMatch(nav, /CtaArrow|→/);
  assert.doesNotMatch(footer, /CtaArrow|→/);
  assert.doesNotMatch(footerNav, /CtaArrow|→/);
  assert.doesNotMatch(share, /CtaArrow|→/);
  assert.doesNotMatch(matches, /CtaArrow|→/);
  assert.doesNotMatch(matchPage, /CtaArrow|→/);
});

test("visitor-facing lineup copy no longer exposes the raw BSD diagnostic", () => {
  const files = [
    "lib/status.ts",
    "lib/lineup-copy.ts",
    "app/api/lineup-status/route.ts",
    "app/selection-status-card.tsx"
  ];
  for (const file of files) {
    const source = readFileSync(new URL(file, ROOT), "utf8");
    assert.doesNotMatch(source, /BSD marked the lineup confirmed/);
    assert.match(source, /Waiting for the official line-up\.|WAITING_FOR_OFFICIAL_LINEUP/);
  }
});
