import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function accountingChecks(page) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const area = page.locator(".books");
  const label = (name) => area.getByLabel(name);
  const check = async (k, v) => {
    await area
      .locator(".pair")
      .filter({ has: page.getByText(k, { exact: true }) })
      .getByText(v, { exact: true })
      .waitFor();
  };
  await page.route(
    "**/api/v1/dealerships/*/accounting",
    (route) =>
      route.fulfill({ status: 503, json: { detail: "Temporary failure" } }),
    { times: 1 },
  );
  await click("Accounting");
  await page.getByRole("button", { name: "Retry", exact: true }).press("Enter");
  await check("Net income", "$4,000.00");
  await area.locator("summary").first().click();
  await check("Debit · Sale receipts pending", "$22,187.50");
  await label("Cash category").selectOption("Sale receipts pending");
  await label("Completed sale").selectOption({ index: 1 });
  await label("Cash amount").fill("25000");
  assert.equal(
    await label("Cash amount").evaluate((n) => n.validity.rangeOverflow),
    true,
  );
  await label("Cash amount").fill("1000");
  await label("Reference or memo").fill("Deposit");
  await click("Post receipt");
  await check("Closing cash", "$1,000.00");
  await check("Net income", "$4,000.00");
  await label("Cash category").selectOption("Deal costs due");
  await label("Completed sale").selectOption({ index: 1 });
  await label("Cash amount").fill("300");
  await label("Reference or memo").fill("Cost settlement");
  await click("Post payment");
  await check("Closing cash", "$700.00");
  await check("Net income", "$4,000.00");
  await label("Cash category").selectOption("Rent");
  await label("Posting date").fill("2024-01-01");
  await label("Cash amount").fill("125.50");
  await label("Reference or memo").fill("=Office");
  await click("Post payment");
  await check("Net income", "$3,874.50");
  await click("Dashboard");
  await click("Accounting");
  await check("Closing cash", "$574.50");
  await label("From date").fill("2025-01-01");
  await check("Opening cash", "-$125.50");
  await label("Through date").fill("2023-01-01");
  await area.getByRole("alert").waitFor();
  await label("From date").fill("2023-01-01");
  await area.getByText("No entries in this period.").waitFor();
  assert(
    await area.getByRole("button", { name: "Export journal CSV" }).isDisabled(),
  );
  await click("All dates");
  const download = page.waitForEvent("download");
  await click("Export journal CSV");
  const csv = await readFile(await (await download).path(), "utf8");
  assert(csv.includes("'=Office") && csv.includes("22187.50"));
  await area.locator("summary").filter({ hasText: "Office" }).click();
  page.once("dialog", (d) => d.dismiss());
  await click("Reverse entry");
  page.once("dialog", (d) => d.accept());
  await click("Reverse entry");
  await check("Net income", "$4,000.00");
  await check("Closing cash", "$700.00");
  let balance = 700;
  for (const category of [
    "Utilities",
    "Payroll",
    "Advertising",
    "Other overhead",
    "Owner contribution",
    "Owner draw",
    "Sales tax due",
    "Government fees due",
    "Trade payoff due",
  ]) {
    await label("Cash category").selectOption(category);
    if (category.endsWith(" due"))
      await label("Completed sale").selectOption({ index: 1 });
    await label("Cash amount").fill("1");
    await label("Reference or memo").fill("Check " + category);
    const receipt = category === "Owner contribution";
    await click(receipt ? "Post receipt" : "Post payment");
    balance += receipt ? 1 : -1;
    await check("Closing cash", "$" + balance + ".00");
  }
  await check("Net income", "$3,996.00");
  await check("Cash out", "$308.00");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log("Accounting checks passed");
}
