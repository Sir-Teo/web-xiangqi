/**
 * English for text helpers called without a translator, so existing callers keep their exact
 * output. Pass the `t` from `useI18n()` instead to get the reader's language.
 */
import { createTranslator, type Translate } from './core';

export const englishTranslate: Translate = /* @__PURE__ */ createTranslator({});
