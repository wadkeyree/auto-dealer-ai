import { navigate } from "./navigation-smoke.mjs";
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
  await navigate(page, "Accounting");
  await page.getByRole("button", { name: "Retry", exact: true }).press("Enter");
  await check("Net income", "$4,000.00");
  await check("Paid inventory", "$0.00");
  await area.locator("summary").filter({ hasText: "Sold" }).click();
  await area
    .locator("summary")
    .filter({ hasText: "Trade inventory through" })
    .click();
  await area
    .getByText("5YJ3E1EA7KF317000 · $4,800.00 · Awaiting intake")
    .waitFor();
  await check("Paid before sale", "$1,000.00");
  await check("Actual gross profit", "$4,000.00");
  await area.locator("summary").filter({ hasText: "Balance sheet" }).click();
  await check("Total assets", "$26,987.50");
  await check("Liabilities and equity", "$26,987.50");
  await check("Deal costs due", "$14,900.00");
  await area.locator("summary").filter({ hasText: "Completed sale" }).click();
  await check("Credit · Vehicle inventory", "$1,000.00");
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
  await area.getByText("Sale receivables, payables and reports").click();
  await area
    .getByText(/Deal costs due · 0 days/)
    .locator("..")
    .getByText("-$14,600.00")
    .waitFor();
  for (const [name, expected] of [
    ["Export sales tax CSV", "937.50"],
    ["Export trial balance CSV", "Vehicle cost"],
  ]) {
    const event = page.waitForEvent("download");
    await click(name);
    assert(
      (await readFile(await (await event).path(), "utf8")).includes(expected),
    );
  }
  await label("Cash category").selectOption("Rent");
  await label("Posting date").fill("2024-01-01");
  await label("Cash amount").fill("125.50");
  await label("Reference or memo").fill("=Office");
  await click("Post payment");
  await check("Net income", "$3,874.50");
  await navigate(page, "Dashboard");
  await navigate(page, "Accounting");
  await check("Closing cash", "$574.50");
  await label("From date").fill("2025-01-01");
  await check("Opening cash", "-$125.50");
  await label("Through date").fill("2023-01-01");
  await area.getByRole("alert").waitFor();
  await label("From date").fill("2023-01-01");
  await area.getByText("No entries in this period.").waitFor();
  await area.getByText(/On hand through 2023-01-01 · 0 vehicles/).waitFor();
  await area.getByText("Sale receivables, payables and reports").click();
  assert(
    await page
      .getByRole("button", { name: "Export sales tax CSV" })
      .isDisabled(),
  );
  assert(
    await area.getByRole("button", { name: "Export journal CSV" }).isDisabled(),
  );
  await click("All dates");
  const download = page.waitForEvent("download");
  await click("Export journal CSV");
  const csv = await readFile(await (await download).path(), "utf8");
  assert(
    csv.includes("'=Office") &&
      csv.includes("22187.50") &&
      csv.includes("1HGCM82633A004352"),
  );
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
  await check("Cash out", "$1,308.00");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const bank = area.locator(".bank");
  await bank.locator("summary").first().click();
  await label("Statement CSV").setInputFiles({
    name: "bank.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "date,reference,description,amount\n2025-01-01,rent-1,Office,-300.00",
    ),
  });
  await click("Import statement");
  await bank.locator("summary").filter({ hasText: "rent-1" }).click();
  await label("Matching cash entry").selectOption({ index: 1 });
  await click("Confirm match");
  await bank.getByText("Transaction matched.").waitFor();
  await click("Unmatch");
  page.once("dialog", (d) => d.accept());
  await click("Remove bank row");
  await bank.getByText("Bank row removed.").waitFor();
  console.log("Accounting and reconciliation checks passed");
}

export async function inventoryChecks(page) {
  await navigate(page, "Accounting");
  const area = page.locator(".books");
  const label = (name) => area.getByLabel(name);
  const check = async (k, v) =>
    area
      .locator(".pair")
      .filter({ has: page.getByText(k, { exact: true }) })
      .getByText(v, { exact: true })
      .waitFor();
  await check("Paid inventory", "$0.00");
  for (const [category, value, total] of [
    ["Owner contribution", "1000", null],
    ["Inventory purchase", "800", "$800.00"],
    ["Inventory repairs", "150", "$950.00"],
    ["Inventory fees", "50", "$1,000.00"],
  ]) {
    await label("Cash category").selectOption(category);
    if (total) {
      await label("Inventory vehicle").selectOption({ index: 1 });
      await label("Posting date").fill("2000-01-01");
      assert(
        await label("Posting date").evaluate((n) => n.validity.rangeUnderflow),
      );
      await label("Posting date").fill(
        await label("Posting date").getAttribute("max"),
      );
    }
    await label("Cash amount").fill(value);
    await label("Reference or memo").fill(category + " fixture");
    await area
      .getByRole("button", { name: total ? "Post payment" : "Post receipt" })
      .click();
    if (total) await check("Paid inventory", total);
    else await check("Closing cash", "$1,000.00");
  }
  await check("Closing cash", "$0.00");
  await check("Total expenses", "$0.00");
  await area.locator("summary").filter({ hasText: "$1,000.00 paid" }).click();
  await check("Inventory repairs", "$150.00");
  await check("Inventory fees", "$50.00");
  await check("Inventory purchase", "$800.00");
  console.log("Inventory payment checks passed");
}
