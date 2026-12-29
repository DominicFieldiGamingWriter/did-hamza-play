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
