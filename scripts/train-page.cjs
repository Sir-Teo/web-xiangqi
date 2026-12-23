/** Opens one of Train's pages from its home, going back first if another page is open. */
async function openTrainPage(page, name) {
  const back = page.getByTestId('train-back');
  await page.getByTestId('train-panel').waitFor();
  if (await back.count()) await back.click();
  await page.getByTestId(`train-open-${name}`).click();
}
module.exports = { openTrainPage };
