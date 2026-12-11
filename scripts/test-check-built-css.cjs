"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { prefixedWithoutStandard } = require("./check-built-css.cjs");

test("finds a rule that kept only the -webkit- form, as Vite 8 built App.css", () => {
  const built = ".app-container{background:var(--bg-panel);-webkit-backdrop-filter:blur(24px);display:flex}"
    + "@media (max-width:768px){.mobile-tabs{-webkit-backdrop-filter:blur(24px)}}";
  assert.deepEqual(prefixedWithoutStandard(built), [
    { property: "backdrop-filter", rule: ".app-container" },
    { property: "backdrop-filter", rule: ".mobile-tabs" },
  ]);
});

test("passes a rule that keeps both forms, in either order", () => {
  assert.deepEqual(prefixedWithoutStandard(".a{-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}"), []);
  assert.deepEqual(prefixedWithoutStandard(".a{backdrop-filter:none;-webkit-backdrop-filter:none}"), []);
});

test("does not read one property as another", () => {
  // `mask-image` is not `mask`, and `-webkit-line-clamp` is the form browsers read.
  assert.deepEqual(prefixedWithoutStandard(".a{-webkit-mask-image:none;mask-image:none}"), []);
  assert.deepEqual(prefixedWithoutStandard(".a{-webkit-line-clamp:2;-webkit-box-orient:vertical}"), []);
  assert.deepEqual(prefixedWithoutStandard(".a{-webkit-mask-image:none;mask-size:cover}"), [{ property: "mask-image", rule: ".a" }]);
});
