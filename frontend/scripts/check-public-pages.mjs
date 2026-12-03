// Check rendered HTML before packaging, and the same pages after publishing.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = process.argv[2];
const pages = [
  ["/", "index", [/<h1\b[^>]*\bid="landing-hero-title"/, /<div\b[^>]*\bdata-rubiks-hero\b/]],
  ["/login", "login", [/<form\b/, /<input\b[^>]*\bname="email"/, /<input\b[^>]*\btype="password"/]],
  ["/register", "register", [/<form\b/, /<input\b[^>]*\bname="org_name"/]],
];

for (const [route, file, markers] of pages) {
  let html;
  if (origin) {
    const response = await fetch(new URL(route, origin), { redirect: "error", signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200, route);
    html = await response.text();
  } else {
    html = await readFile(`.next/server/app/${file}.html`, "utf8");
  }
  const document = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert.match(document, /<link\b[^>]*\brel="stylesheet"/, `${route} is missing its stylesheet`);
  const main = document.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0] ?? "";
  for (const marker of markers) assert.match(main, marker, `${route} rendered the wrong page`);
  console.log(`OK ${route}`);
}
