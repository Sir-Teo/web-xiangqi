/**
 * No English on screen: opens the app in Simplified Chinese, Traditional Chinese and
 * Vietnamese, visits the main panels and dialogs at a desktop and a phone size, and lists
 * every English word a reader would see or hear (visible text, aria-label, title, placeholder).
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-no-english-browser.cjs
 *   ... --report   prints what it found and exits 0 (for tracking what is left)
 *
 * Names that stay as they are in every language (formats, the engine, sites, units, move
 * notation) are allowed below. Anything else in Latin letters fails the run, except in
 * Vietnamese, which is written in Latin letters: there a word fails only if it is an
 * English word from the list of common UI words the app uses.
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const reportOnly = process.argv.includes('--report');

/** Words that are names, not English: formats, products, sites, units, abbreviations. */
const ALLOWED = new Set([
  'pgn', 'fen', 'uci', 'ucci', 'xqf', 'cbr', 'cbl', 'wxf', 'iccs', 'dhtmlxq', 'png', 'json', 'url',
  'pikafish', 'stockfish', 'nnue', 'wasm', 'simd', 'chessdb', 'chessdb.cn', 'multipv', 'elo',
  'kb', 'mb', 'gb', 'ms', 'nps', 'knps', 'mnps', 'cp', 'wdl', 'pv', 'github', 'cc0', 'gpl',
  'ctrl', 'cmd', 'shift', 'alt', 'esc', 'enter', 'tab', 'home', 'end', 'web', 'xiangqi', 'ok',
  'cpu', 'yyyy', 'xiangqi-setup',
  // Engine build names, as the engine reports them.
  'single', 'threaded', 'single-simd', 'threaded-simd', 'single-relaxed-simd', 'threaded-relaxed-simd',
]);

/**
 * Text that stays English on purpose: PGN tag names and values (the format is English), and the
 * language picker's own label, which says "Language" in English so a reader lost in another
 * language can find it.
 */
const ALLOWED_PHRASES = [/\bTermination\b/g, /\btime forfeit\b/g, /· Language\b/g];

/** Loanwords a language's own text uses on purpose: Vietnamese writes "engine" for the engine. */
const LOANWORDS = { vi: new Set(['engine']) };

/**
 * English words the interface uses; in Vietnamese (Latin script) only these count as
 * English, since a Vietnamese word can look like any Latin token.
 */
const ENGLISH_UI_WORDS = new Set(`
  the and of to for with from your this that you game games move moves board analysis analyse analyze
  engine review library train play new open save saved copy share link download import export settings
  close cancel undo redo delete rename load start stop resume pause show hide more less best line lines
  position side red black draw win loss mate checkmate stalemate notes note comment comments study
  puzzle puzzles daily streak hint solution retry mistake mistakes accuracy depth search searching
  ready loading opening openings book cloud graph tree flip arrows commands help guide language theme
  board pieces sound sounds clock time minutes seconds variation variations main branch result
  previous next first last back forward clear reset apply done yes no off on auto manual
`.trim().split(/\s+/));

const LOCALES = [
  { browser: 'zh-CN', lang: 'zh-Hans', latinScript: false },
  { browser: 'zh-TW', lang: 'zh-Hant', latinScript: false },
  { browser: 'vi-VN', lang: 'vi', latinScript: true },
];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

/** Every visible string a reader meets: text nodes, plus the names assistive tech reads out. */
function collectStrings() {
  const visible = (element) => {
    if (!element || element.closest('[aria-hidden="true"], [hidden], .engine-output-terminal, code, kbd, .sr-skip-i18n')) return false;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    return element.getClientRects().length > 0;
  };
  const found = [];
  const describe = (element) => {
    const id = element.id ? `#${element.id}` : '';
    const testId = element.getAttribute('data-testid');
    const cls = typeof element.className === 'string' && element.className ? `.${element.className.trim().split(/\s+/)[0]}` : '';
    return `${element.tagName.toLowerCase()}${id}${testId ? `[data-testid=${testId}]` : ''}${cls}`;
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    if (text && visible(node.parentElement)) found.push({ text, where: describe(node.parentElement) });
  }
  for (const element of document.body.querySelectorAll('[aria-label], [title], [placeholder]')) {
    if (!visible(element)) continue;
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const text = element.getAttribute(name)?.trim();
      if (text) found.push({ text, where: `${describe(element)}@${name}` });
    }
  }
  return found;
}

/** Move notation, coordinates, numbers and file names are not words. */
function englishWords(text, locale) {
  const cleaned = ALLOWED_PHRASES.reduce((rest, phrase) => rest.replace(phrase, ' '), text)
    .replace(/https?:\/\/\S+/g, ' ')
    // A FEN cut short with an ellipsis, as in the import field's placeholder.
    .replace(/\b[rnbakcpRNBAKCP1-9]+(?:\/[rnbakcpRNBAKCP1-9]*)*\/…(?: [wb](?: \S+){0,4})?/g, ' ')
    .replace(/\b[rnbakcpRNBAKCP1-9]+(?:\/[rnbakcpRNBAKCP1-9]+){9}(?: [wb](?: \S+){0,4})?/g, ' ')
    .replace(/\b[\w.-]+\.(?:pgn|xqf|cbr|cbl|json|png|txt)\b/gi, ' ')
    .replace(/\b[a-i][0-9][a-i][0-9]\b/g, ' ')
    .replace(/\b[KAEBHNRCPkaebhnrcp][1-9a-i][+\-=.][1-9]\b/g, ' ');
  const words = cleaned.match(/[A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z]/g) ?? [];
  return words.filter((word) => {
    const lower = word.toLowerCase().replace(/[’']s$/, '');
    if (lower.length < 3 || ALLOWED.has(lower) || LOANWORDS[locale.lang]?.has(lower)) return false;
    if (locale.latinScript) return ENGLISH_UI_WORDS.has(lower);
    return true;
  });
}

async function scan(page, locale, state, problems) {
  await page.waitForTimeout(150);
  const strings = await page.evaluate(collectStrings);
  for (const { text, where } of strings) {
    const words = englishWords(text, locale);
    if (words.length > 0) problems.push({ locale: locale.lang, state, where, text: text.slice(0, 140) });
  }
}

async function clickIfVisible(locator) {
  if (await locator.count() === 0) return false;
  const first = locator.first();
  if (!await first.isVisible()) return false;
  await first.click();
  return true;
}

async function closeDialogs(page) {
  for (let i = 0; i < 3; i++) {
    if (await page.locator('[role="dialog"]:visible').count() === 0) return;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
  }
}

async function sweep(browser, locale, viewport, problems) {
  const context = await browser.newContext({ locale: locale.browser, viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(base);
    await page.waitForFunction((lang) => document.documentElement.lang === lang, locale.lang, { timeout: 20000 });
    await page.waitForSelector('.board-container, [data-testid="board"], .xiangqi-board', { timeout: 20000 }).catch(() => undefined);
    const at = (name) => `${viewport.name}: ${name}`;
    await scan(page, locale, at('first screen'), problems);

    const tabs = viewport.name === 'phone'
      ? ['mobile-view-analysis', 'mobile-analysis-tab-moves', 'mobile-analysis-tab-engine', 'mobile-analysis-tab-review', 'mobile-analysis-tab-graph', 'mobile-analysis-tab-library', 'mobile-view-train']
      : ['left-panel-tab-graph', 'left-panel-tab-library', 'left-panel-tab-train', 'analysis-tab-engine', 'analysis-tab-review', 'analysis-tab-tree'];
    for (const tab of tabs) {
      if (await clickIfVisible(page.getByTestId(tab))) await scan(page, locale, at(tab), problems);
    }

    // Top bar actions, in their fixed order: flip, arrows, new game, library, commands, settings.
    const actions = page.locator('.top-action-buttons .top-action-btn');
    if (await actions.count() >= 6) {
      if (await clickIfVisible(actions.nth(2))) { await scan(page, locale, at('new game dialog'), problems); await closeDialogs(page); }
      if (await clickIfVisible(actions.nth(5))) { await scan(page, locale, at('settings'), problems); await closeDialogs(page); }
    }
    if (await clickIfVisible(page.getByTestId(viewport.name === 'phone' ? 'mobile-command-palette-btn' : 'command-palette-btn'))) {
      await scan(page, locale, at('command palette'), problems);
      await closeDialogs(page);
    }
    assert.deepEqual(errors, [], `${locale.lang} ${viewport.name}: page errors`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await browserType.launch();
  const problems = [];
  try {
    for (const locale of LOCALES) {
      for (const viewport of VIEWPORTS) await sweep(browser, locale, viewport, problems);
    }
  } finally {
    await browser.close();
  }
  const unique = new Map();
  for (const problem of problems) {
    const key = `${problem.locale}|${problem.where}|${problem.text}`;
    if (!unique.has(key)) unique.set(key, problem);
  }
  const byLocale = new Map();
  for (const problem of unique.values()) byLocale.set(problem.locale, (byLocale.get(problem.locale) ?? 0) + 1);
  for (const problem of unique.values()) console.log(`${problem.locale} | ${problem.state} | ${problem.where} | ${problem.text}`);
  const summary = LOCALES.map(({ lang }) => `${lang} ${byLocale.get(lang) ?? 0}`).join(', ');
  if (unique.size > 0 && !reportOnly) {
    console.error(`FAIL: English left on screen (${summary})`);
    process.exit(1);
  }
  console.log(unique.size > 0 ? `REPORT: English left on screen (${summary})` : 'PASS: no English on screen in zh-Hans, zh-Hant or vi');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
