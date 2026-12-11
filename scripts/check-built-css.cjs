#!/usr/bin/env node
"use strict";

/**
 * Fails when a built stylesheet keeps a vendor-prefixed property without its standard form.
 *
 * Vite 8 minifies CSS with Lightning CSS, which treats `backdrop-filter` and
 * `-webkit-backdrop-filter` as one property and keeps the last of the two. The source wrote the
 * standard form first, so every frosted panel shipped with only the prefixed form and drew no
 * blur in Chromium or Firefox. This reads the build, not the source, because the source looked right.
 *
 *   npm run build:react && node scripts/check-built-css.cjs [distDir]
 */
const fs = require("node:fs");
const path = require("node:path");

/**
 * Properties that browsers other than Safari read only in their standard form. Not every
 * `-webkit-` property: `-webkit-line-clamp`, `-webkit-box-orient` and `-webkit-font-smoothing`
 * are the forms browsers actually read.
 */
const NEEDS_STANDARD_FORM = [
  "backdrop-filter",
  "mask",
  "mask-image",
  "mask-size",
  "mask-position",
  "mask-repeat",
  "clip-path",
  "user-select",
  "background-clip",
  "box-decoration-break",
  "text-decoration",
  "appearance",
  "text-size-adjust",
  "hyphens",
];

/** Every declaration block that sets `-webkit-<property>` without `<property>`. */
function prefixedWithoutStandard(css) {
  const found = [];
  // Declaration blocks hold no braces of their own, so the innermost `{...}` is a rule's
  // declarations whatever at-rules wrap it.
  for (const block of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const selector = block[1].trim();
    const declarations = block[2];
    for (const property of NEEDS_STANDARD_FORM) {
      const prefixed = new RegExp(`(^|[;\\s])-webkit-${property}\\s*:`).test(declarations);
      const standard = new RegExp(`(^|[;\\s])${property}\\s*:`).test(declarations);
      if (prefixed && !standard) found.push({ property, rule: selector.slice(-80) });
    }
  }
  return found;
}

function stylesheets(dist) {
  const assets = path.join(dist, "assets");
  return fs.readdirSync(assets).filter((name) => name.endsWith(".css")).map((name) => path.join(assets, name));
}

function main() {
  const dist = path.resolve(process.argv[2] || path.join(__dirname, "..", "dist"));
  const files = stylesheets(dist);
  if (files.length === 0) {
    console.error(`check-built-css: no stylesheets in ${path.join(dist, "assets")}; run npm run build:react first.`);
    process.exit(1);
  }
  const problems = files.flatMap((file) =>
    prefixedWithoutStandard(fs.readFileSync(file, "utf8")).map((item) => ({ file: path.basename(file), ...item })));
  for (const { file, rule, property } of problems) {
    console.error(`MISSING ${file}: "${rule}" sets -webkit-${property} without ${property}`);
  }
  if (problems.length) {
    console.error("\nWrite the -webkit- form before the standard one in the source: the minifier keeps the last of the two.");
    process.exit(1);
  }
  console.log(`ok   ${files.length} stylesheets keep the standard form of every prefixed property`);
}

module.exports = { NEEDS_STANDARD_FORM, prefixedWithoutStandard };
if (require.main === module) main();
