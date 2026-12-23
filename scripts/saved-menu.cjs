/** Opens a saved game's "More" menu if it is closed, and returns one of its buttons. */
async function savedMenu(page, id, action) {
  const menu = page.getByTestId(`saved-menu-${id}`);
  if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
  return page.getByTestId(`${action}-saved-${id}`);
}

/** Opens the library's "Import, export and backup" section if it is closed. */
async function openLibraryTools(page) {
  const tools = page.getByTestId('library-tools');
  if (!await tools.evaluate(node => node.open)) await tools.locator(':scope > summary').click();
  if (!await tools.evaluate(node => node.open)) throw new Error('The library tools did not open.');
  return tools;
}

module.exports = { savedMenu, openLibraryTools };
