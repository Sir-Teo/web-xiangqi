/** Switches between Play and Analysis from Commands, which has both on every screen size. */
async function setWorkspaceMode(page, mode) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.locator(`[data-command-id="${mode === 'play' ? 'play-mode' : 'start-engine-analysis'}"] button`).click();
  await page.locator('[data-command-palette]').waitFor({ state: 'detached' });
}
module.exports = { setWorkspaceMode };
