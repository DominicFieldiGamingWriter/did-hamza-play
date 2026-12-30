import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");

test("proxy matcher stays on page routes and still covers club-friendly redirects", () => {
  assert.equal(
    source.includes('"/((?!api(?:/|$)|_next/static|_next/image|.*\\\\..*).*)"'),
    true
  );
  assert.equal(source.includes('matcher: ["/:path*"]'), false);
  assert.match(source, /CLUB_FRIENDLY_MATCH_SLUGS/);
  assert.match(source, /NextResponse\.redirect\(destination, 301\)/);
  assert.match(source, /pathname === "\/maintenance"/);
  assert.match(source, /hamzaMaintenance/);
});

test("security headers remain configured for every path in next.config", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /source:\s*"\/:path\*"/);
  assert.match(config, /X-Content-Type-Options/);
  assert.match(config, /X-Frame-Options/);
  assert.match(config, /Referrer-Policy/);
  assert.match(config, /Permissions-Policy/);
  assert.match(config, /Strict-Transport-Security/);
  assert.match(config, /X-Permitted-Cross-Domain-Policies/);
});
