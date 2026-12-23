/**
 * After a reload, takes the game back. A study the library holds unchanged returns by itself;
 * any other game is offered with a Restore button. `back` is something only the game shows.
 */
async function restoreGame(page, back = page.locator('.mtree-chip')) {
  const restore = page.getByRole('button', { name: 'Restore', exact: true });
  await back.or(restore).first().waitFor({ state: 'attached' });
  if (await restore.count()) await restore.click();
}

module.exports = { restoreGame };
