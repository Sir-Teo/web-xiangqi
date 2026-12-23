/** Opens the top bar's Share menu if it is closed. Wider screens only; phones have the board menu. */
async function openShare(page) {
  const button = page.getByTestId('share-btn');
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click();
  await page.getByTestId('share-menu').waitFor();
}

module.exports = { openShare };
