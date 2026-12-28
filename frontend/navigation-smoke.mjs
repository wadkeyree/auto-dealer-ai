export async function menu(page) {
  if (
    page.viewportSize().width < 1080 &&
    !(await page.locator("dialog.drawer[open]").count())
  ) {
    await page.getByRole("button", { name: "Open menu" }).click();
  }
}
export async function navigate(page, name) {
  await menu(page);
  await page
    .locator(".rail:visible")
    .getByRole("button", { name, exact: true })
    .click();
}
