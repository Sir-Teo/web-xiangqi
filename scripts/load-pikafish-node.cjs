const fs = require("fs");
const os = require("os");
const path = require("path");

function exactVariantForNode(requestedVariant) {
  const requested = String(requestedVariant || "threaded").trim();
  if (requested === "auto") return "threaded-simd";
  if (coreJsFileForVariant(requested, true)) return requested;
  throw new Error(`Unsupported Pikafish variant: ${requested}`);
}

const CORE_FILES = {
  "single": "pikafish-core-single.js",
  "single-simd": "pikafish-core-single-simd.js",
  "single-relaxed-simd": "pikafish-core-single-relaxed-simd.js",
  "threaded": "pikafish-core.js",
  "threaded-simd": "pikafish-core-simd.js",
  "threaded-relaxed-simd": "pikafish-core-relaxed-simd.js",
};

function coreJsFileForVariant(variant, quiet) {
  if (Object.hasOwn(CORE_FILES, variant)) return CORE_FILES[variant];
  if (quiet) return null;
  throw new Error(`Unsupported Pikafish variant: ${variant}`);
}

function copyAsCjs(srcPath, label) {
  if (!fs.existsSync(srcPath)) {
    throw new Error(`${srcPath} not found. Build first.`);
  }
  const outPath = path.join(os.tmpdir(), `${label}-${process.pid}.cjs`);
  fs.copyFileSync(srcPath, outPath);
  return outPath;
}

function loadPikafishNode(distDir, requestedVariant, label = "pikafish-node") {
  const variant = exactVariantForNode(requestedVariant);
  const wrapperPath = copyAsCjs(path.join(distDir, "pikafish.js"), `${label}-wrapper`);
  const corePath = copyAsCjs(path.join(distDir, coreJsFileForVariant(variant)), `${label}-core-${variant}`);
  return {
    variant,
    createPikafish: require(wrapperPath),
    coreFactory: require(corePath),
    // Pass both so the wrapper reports the core that was actually loaded.
    allowSIMD: variant.includes("simd"),
    allowRelaxedSIMD: variant.includes("relaxed"),
  };
}

/** The engine to check: `dist/` once something has built it, otherwise the copy checked in under `public/`. */
function engineDir() {
  const root = path.resolve(__dirname, "..");
  const dist = path.join(root, "dist");
  return fs.existsSync(path.join(dist, "engine-assets.json")) ? dist : path.join(root, "public");
}

module.exports = {
  engineDir,
  loadPikafishNode,
};
