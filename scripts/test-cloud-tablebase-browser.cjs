/**
 * The cloud book reads a solved endgame as a result, not a pawn count.
 *
 * chessdb.cn answers a tablebase position with a score of 30000 less the plies
 * to mate and a note such as "! (W-M-0009)"; written as pawns that was
 * "+299.9". The replies below are the ones chessdb gave for rook against two
 * advisors on 2026-12-06, served from a route so the check needs no network.
 *
 *   XIANGQI_QA_URL=http://127.0.0.1:5173/web-xiangqi/ node scripts/test-cloud-tablebase-browser.cjs
 */
const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');

const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
const FEN = '3aka3/9/9/9/9/9/9/9/9/R4K3 w - - 0 1';
const BOOK = 'move:a0d0,score:29991,rank:2,note:! (W-M-0009)|move:f0f1,score:29989,rank:1,note:* (W-M-0011)';
const PV = 'score:29991,depth:9,pv:a0d0|e9e8|d0d4|f9e9|d4e4|e9f9|e4e8|f9f8|f0e0';

(async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: width < 900 ? 844 : 900 }, hasTouch: width < 900, isMobile: width < 900 });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/chessdb.php*', (route) => {
        const action = new URL(route.request().url()).searchParams.get('action');
        return route.fulfill({ body: action === 'querypv' ? PV : action === 'queryall' ? BOOK : 'unknown', contentType: 'text/plain' });
      });
      await page.goto(`${base}?fen=${encodeURIComponent(FEN)}`);
      if (width < 900) {
        await page.getByTestId('mobile-view-analysis').click();
        await page.getByTestId('mobile-analysis-tab-graph').click();
      }
      await page.getByTestId('cloud-book-enable').click();
      const best = page.getByTestId('cloud-book-move-a0d0');
      await best.waitFor();
      const text = await best.innerText();
      assert.match(text, /Tablebase: Red mates in 5/);
      assert.match(text, /\+M5/);
      assert.doesNotMatch(text, /299|W-M-/, 'the raw score or code leaked through');
      assert.match(await page.getByTestId('cloud-book-move-f0f1').innerText(), /Red mates in 6[\s\S]*\+M6/);
      assert.match(await best.getAttribute('aria-label'), /score \+M5 Red POV, Tablebase: Red mates in 5/);
      await page.getByTestId('cloud-pv').waitFor();
      assert.match(await page.getByTestId('cloud-pv').innerText(), /depth 9 · \+M5/);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS: the cloud book reads tablebase and mate scores as results, at 1440px and 390px');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
