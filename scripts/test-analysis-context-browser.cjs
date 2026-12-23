const assert = require('node:assert/strict');
const { browserType } = require('./qa-browser.cjs');
const base = process.env.XIANGQI_QA_URL || 'http://127.0.0.1:5173/web-xiangqi/';
(async () => {
 const browser = await browserType.launch();
 try {
  for (const [width, height] of [[390,844],[320,568],[844,390]]) {
   const page = await browser.newPage({viewport:{width,height}, hasTouch:true});
   await page.goto(base + '?moves=h2e2');
   await page.waitForFunction(()=>/ b - - 1 1$/.test(document.querySelector('.bottombar-fen')?.title||''));
   const initialFen=await page.locator('.bottombar-fen').getAttribute('title');
   const board=page.locator('.xiangqi-board');
   await page.getByTestId('mobile-view-analysis').click();
   // The real board stays beside or above the panel, whole and in proportion.
   for (const tab of ['moves','review','graph']) {
    await page.getByTestId(`mobile-analysis-tab-${tab}`).click();
    const [boardBox,tabs,bar]=await Promise.all([board.boundingBox(),page.locator('.mobile-analysis-tabs').boundingBox(),page.locator('.mobile-tab-bar').boundingBox()]);
    assert.ok(boardBox.width>=170&&Math.abs(boardBox.width/boardBox.height-.9)<.02,`${width}px ${tab}: ${JSON.stringify(boardBox)}`);
    assert.ok(width>height ? boardBox.x+boardBox.width<=tabs.x : boardBox.y+boardBox.height<=tabs.y,`${width}px ${tab}: the panel covers the board`);
    assert.ok(boardBox.y+boardBox.height<=bar.y);
    const piece=await page.locator('.piece').first().boundingBox();
    assert.ok(Math.abs(piece.width-piece.height)<1,'Pieces stay round');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
   }
   await page.screenshot({path:`/tmp/xiangqi-context-${width}.png`});
   // It is a working board.
   await page.locator('.xiangqi-board .hitbox[data-file="7"][data-rank="9"]').click();
   await page.locator('.xiangqi-board .hitbox[data-file="6"][data-rank="7"]').click();
   await page.waitForFunction(fen=>document.querySelector('.bottombar-fen').title!==fen,initialFen);
   for (const id of ['mobile-open-library-btn','mobile-view-train']) {
    await page.getByTestId(id).click();
    await page.locator('.board-stage').waitFor({state:'hidden'});
   }
   // Large text gives the panel the room.
   await page.getByTestId('mobile-view-analysis').click();
   await page.evaluate(()=>document.documentElement.style.fontSize='32px');
   const panel=await page.locator('#left-panel-content').boundingBox();
   assert.ok(panel.height>=100,`${width}px at 32px text leaves the panel ${panel.height}px`);
   await page.getByTestId('mobile-view-board').click();
   await page.locator('.mobile-board-header').waitFor();
   await page.close();
  }
  console.log('PASS: phone analysis keeps a whole, working board beside its panel at three sizes, and gives way at 200% text');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
