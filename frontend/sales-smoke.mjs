import { navigate } from "./navigation-smoke.mjs";
import { catalogChecks } from "./catalog-smoke.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function salesChecks(page) {
  const click = (name) =>
    page
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const label = (name) => page.locator(".sales").getByLabel(name);
  const wait = (t) => page.getByText(t, { exact: true }).first().waitFor();
  const yes = () => page.once("dialog", (d) => d.accept());
  await navigate(page, "Inventory");
  await click("Manage vehicle");
  await page.getByLabel("Inspector or shop").fill("Fixture");
  await page.getByLabel("Inspection result").selectOption("pass");
  await page.getByLabel("Findings").fill("Reinspection complete");
  await click("Record inspection");
  await wait("Reinspection complete");
  yes();
  await click("Mark ready for sale");
  await page.getByRole("button", { name: "Reopen vehicle" }).waitFor();
  await navigate(page, "Inventory");
  await click("Start sale");
  assert(
    (
      await page
        .getByLabel("Sale vehicle")
        .locator("option:checked")
        .textContent()
    ).includes("Manual Honda"),
  );
  await click("All deals");
  await catalogChecks(page);
  await navigate(page, "Sales");
  await wait("No matching deals.");
  async function begin() {
    await click("New deal");
    await label("Sale vehicle").selectOption({ index: 1 });
    await label("Buyer and lead").selectOption({ index: 1 });
  }
  await begin();
  await label("Selling price").fill("20000");
  await click("Calculate order");
  await wait("$21,250.00");
  await click("Save buyer order");
  await wait("Buyer order saved");
  yes();
  await click("Reserve vehicle");
  await wait("Order status updated");
  page.once("dialog", (d) => d.dismiss());
  await click("Cancel order");
  yes();
  await click("Cancel order");
  await page
    .getByRole("button", { name: "Reserve vehicle" })
    .waitFor({ state: "hidden" });
  await page.getByText(/· Canceled ·/).waitFor();
  await click("All deals");
  await label("Deal status").selectOption("Canceled");
  await page.locator(".sales .item").waitFor();
  await begin();
  await label("Eligible same-transaction trade-in").check();
  await label("Finance remaining balance").check();
  for (const [name, value] of [
    ["Selling price", "20000"],
    ["Document processing fee", "100"],
    ["Title and registration fees", "150"],
    ["Down payment", "2000"],
    ["Trade VIN", "5YJ3E1EA7KF317000"],
    ["Trade year and make", "2019 Tesla"],
    ["Trade allowance", "5000"],
    ["Trade loan payoff", "6000"],
    ["Dealer trade valuation", "4800"],
    ["Term in months", "60"],
    ["Loan APR", "6"],
    ["Verified vehicle investment", "15500"],
    ["Final selling costs", "400"],
    ["Terms and disclosures", "Review the attached inspection."],
  ]) {
    await label(name).fill(value);
  }
  await click("Calculate order");
  for (const value of ["$937.50", "$20,187.50", "$390.28", "$4,000.00"])
    await wait(value);
  await click("Save buyer order");
  await wait("Buyer order saved");
  await page.evaluate(() => {
    window.print = () => {
      window.printCalled = true;
    };
  });
  await click("Print buyer order");
  assert(await page.evaluate(() => window.printCalled));
  await page.emulateMedia({ media: "print" });
  assert(await page.locator(".printorder").isVisible());
  assert(!(await page.getByText(/Dealer only/).isVisible()));
  await page.emulateMedia({ media: "screen" });
  if (await page.getByRole("button", { name: "Draft Form 130-U" }).count()) {
    const pending = page.waitForEvent("download");
    await click("Draft Form 130-U");
    const pdf = await readFile(await (await pending).path());
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  }
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  yes();
  await click("Reserve vehicle");
  await page.getByText(/· Reserved ·/).waitFor();
  await navigate(page, "Inventory");
  await page.locator('.stockrow .stockStage[data-stage="Reserved"]').waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Start sale" }).count(),
    0,
  );
  await navigate(page, "Sales");
  await label("Deal status").selectOption("Reserved");
  await click(/Demo Customer/);
  yes();
  await click("Complete sale");
  await wait("Recorded gross profit");
  await navigate(page, "Inventory");
  await page.getByText(/Record an acquired/).waitFor();
  await navigate(page, "CRM");
  await labelCRM();
  async function labelCRM() {
    await page.getByLabel("Filter by stage").selectOption("Won");
    await page.locator(".crm .item").nth(1).waitFor();
  }
  await navigate(page, "Sales");
  await label("Deal status").selectOption("Completed");
  await click(/Demo Customer/);
  await wait("Recorded gross profit");
  assert.equal(
    await page.getByRole("button", { name: "Complete sale" }).count(),
    0,
  );
  console.log("Sales and buyer order checks passed");
}
