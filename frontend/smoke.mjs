import { navigate, menu } from "./navigation-smoke.mjs";
import { operationsChecks } from "./operations-smoke.mjs";
import { titleChecks } from "./title-smoke.mjs";
import { accountingChecks, inventoryChecks } from "./accounting-smoke.mjs";
import { salesChecks } from "./sales-smoke.mjs";
import { crmChecks } from "./crm-smoke.mjs";
import { studioChecks } from "./studio-smoke.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const reverse = !!process.env.SMOKE_REVERSE;
  const phone = { width: 375, height: 812 };
  const desktop = { width: 1360, height: 900 };
  const page = await browser.newPage({
    viewport: reverse ? phone : desktop,
    hasTouch: reverse,
  });
  page.setDefaultTimeout(16000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.SMOKE_API) {
    await page.context().route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      const query = new URL(route.request().url()).search;
      await route.fulfill({
        response: await route.fetch({
          url: process.env.SMOKE_API + path + query,
        }),
      });
    });
  }
  await page.goto(process.env.SMOKE_URL || "http://127.0.0.1:3137");
  await page.getByLabel("Demo token").fill(process.env.LOCAL_DEMO_TOKEN);
  const filterStage = async (name) => {
    const select = page.getByLabel("Inventory stage");
    if (await select.isVisible())
      await select.selectOption(name === "All stages" ? "" : name);
    else
      await page.locator(".fleetFilters").getByRole("button", { name }).click();
  };
  const click = (name) => page.getByRole("button", { name }).first().click();
  await click("Open workspace");
  await page.getByLabel("Dealership").selectOption(process.env.SMOKE_DEALER);
  await page.getByRole("heading", { name: "Inventory", exact: true }).waitFor();
  if (reverse) {
    await page.getByRole("button", { name: "Open menu" }).tap();
    await page.getByRole("button", { name: "Close menu" }).tap();
    await menu(page);
    await page.keyboard.press("Escape");
    await menu(page);
    await page.getByTitle("Theme").tap();
  }
  await navigate(page, "Dashboard");
  await page.getByText(/Save a manual evaluation/).waitFor();
  await navigate(page, "Inventory");
  await page.getByText(/Record an acquired/).waitFor();
  await navigate(page, "Sales");
  await click("New deal");
  await click("Open inventory");
  await click("Import from acquisition");
  await page.getByText(/No eligible deals/).waitFor();
  await click("Go to analyzer");
  await page.getByPlaceholder("17-character VIN").waitFor();
  await navigate(page, "Vehicle intelligence");
  await page.getByPlaceholder("17-character VIN").fill("1HGCM82633A004352");
  if (process.env.SMOKE_FIXTURE_VIN) {
    console.log("Using a simulated VIN response");
    await page.route("**/api/v1/vin/**", (route) =>
      route.fulfill({
        json: {
          source: "Fixture",
          year: "2003",
          make: "HONDA",
          model: "Accord",
          specs: { Engine: "J30A4" },
          warning: null,
          recalls: null,
        },
      }),
    );
  }
  await page.route(
    "**/api/v1/vin/**",
    (route) =>
      route.fulfill({
        status: 503,
        json: { detail: "VIN service unavailable" },
      }),
    { times: 1 },
  );
  await click("Decode");
  await page.getByText("VIN service unavailable").waitFor();
  await click("Decode");
  await page.getByText("J30A4").waitFor();
  const campaigns = page.locator(".specs > details > summary");
  console.log(await campaigns.innerText());
  await campaigns.click();
  if ((await campaigns.innerText()) === "Recall service unavailable") {
    await page.getByText(/Year, make and model matches only/).waitFor();
  } else {
    await page.locator(".specs details details summary").first().click();
  }
  assert.equal(
    await page.locator(".specs a").getAttribute("href"),
    "https://www.nhtsa.gov/recalls",
  );
  await click("Use in analyzer");
  assert.match(
    await page.getByPlaceholder("Enter or decode").inputValue(),
    /Accord/i,
  );
  await navigate(page, "Opportunities");
  const template = page.waitForEvent("download");
  await page.getByText("Download CSV template").click();
  const head = await (
    await import("node:fs/promises")
  ).readFile(await (await template).path(), "utf8");
  const csv = page.getByLabel("Opportunity CSV");
  async function rank(content) {
    await csv.setInputFiles({
      name: "lots.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(content),
    });
    await click("Rank opportunities");
  }
  await rank("invalid");
  await page.getByText(/Use the exact header/).waitFor();
  await rank(
    head +
      "1HGCM82633A004352,Car one,clean,10000,500,150,2000,50,100,15000,1000,500\n5YJ3E1EA7KF317000,Car two,salvage,9000,200,200,1000,50,100,15000,1000,500",
  );
  await page.getByText("2 of 2 vehicles").waitFor();
  assert(
    (await page.locator(".opportunities .item").first().innerText()).includes(
      "Car two",
    ),
  );
  await page.getByLabel("Title filter").selectOption("clean");
  await page.getByLabel("Search opportunities").fill("Car two");
  await page.getByText("0 of 2 vehicles").waitFor();
  await page.getByLabel("Search opportunities").fill("1hg");
  await click("Car one");
  assert.equal(
    await page.getByPlaceholder("Enter or decode").inputValue(),
    "Car one",
  );
  await navigate(page, "Sample lots");
  await click("Honda Accord");
  await click("Calculate scenarios");
  await page.locator(".summary b").getByText("$1,500").waitFor();
  await click("Review deal");
  await page.getByText("Acquisition review").waitFor();
  await navigate(page, "Assistant");
  await page.getByText(/Verify title history/).waitFor();
  await click("Open current deal");
  await click(/^Save$/);
  await page.getByText("Evaluation saved").waitFor();
  if (reverse) await navigate(page, "Theme");
  await page.setViewportSize(reverse ? desktop : phone);
  await navigate(page, "Theme");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await navigate(page, "Saved");
  await click("Honda Accord");
  assert.equal(
    await page.getByPlaceholder("17-character VIN").inputValue(),
    "1HGCM82633A004352",
  );
  await page.locator(".dark").waitFor();
  await navigate(page, "Theme");
  await page.locator(".dark").waitFor({ state: "detached" });
  if (reverse) await navigate(page, "Theme");
  await navigate(page, "Sample lots");
  await click("Tesla Model 3");
  await click("Review deal");
  await page.getByText(/Confirm rebuild eligibility/).waitFor();
  await page.getByText(/Simulated history/).waitFor();
  await navigate(page, "New evaluation");
  const vin = page.getByPlaceholder("17-character VIN");
  assert.equal(await vin.inputValue(), "");
  assert(await page.getByRole("button", { name: "Decode" }).isDisabled());
  await vin.fill("IIIIIIIIIIIIIIIII");
  assert(!(await vin.evaluate((input) => input.checkValidity())));
  await vin.fill("1hgcm82633a004352");
  await page.getByPlaceholder("Enter or decode").fill("Manual Honda");
  await page.getByLabel("Reported title").selectOption("salvage");
  await page.getByText(/Include structural repairs/).waitFor();
  await page.getByLabel("Reported title").selectOption("clean");
  const fields = page.locator(
    "form.desk:not(.valuation) input[type=number], form.settings:not([hidden] *) input[type=number]",
  );
  await fields.first().fill("-1");
  assert(!(await fields.first().evaluate((input) => input.checkValidity())));
  for (const [i, x] of [
    10000, 14600, 500, 300, 800, 400, 200, 2000,
  ].entries()) {
    await fields.nth(i).fill(String(x));
  }
  await click("Calculate scenarios");
  await page.locator(".summary b").getByText("$2,400").waitFor();
  const summary = await page.locator(".summary:visible").innerText();
  for (const x of ["$12,000", "20%", "$10,400"])
    assert(summary.includes(x), summary);
  await click("Price with comparables");
  if (reverse) {
    await page.getByLabel("Odometer (mi)").fill("50000");
    const zip = page.getByLabel("US ZIP");
    await zip.fill("12");
    assert(!(await zip.evaluate((x) => x.checkValidity())));
    await zip.fill("00000");
    page.once("dialog", (d) => d.dismiss());
    await click("Request retail price");
    page.once("dialog", (d) => d.accept());
    await click("Request retail price");
    await page.getByText(/No usable MarketCheck price/).waitFor();
    await zip.fill("78701");
    page.once("dialog", (d) => d.accept());
    await click("Request retail price");
    await page.getByText(/Retail benchmark attached/).waitFor();
    await click("Use retail estimate");
    assert.equal(await fields.nth(1).inputValue(), "13000.00");
    await navigate(page, "Market value");
    page.once("dialog", (d) => d.accept());
    await click("Request retail price");
    await page.getByText(/daily lookup limit reached/).waitFor();
  } else await page.getByText(/No paid lookups enabled/).waitFor();
  const panel = page.locator(".valuation");
  const source = panel.getByLabel("Listing reference");
  await panel.getByLabel("Year, model & trim").fill("Manual Honda");
  await panel.getByLabel("Market area").fill("Austin");
  await panel.getByLabel("Subject mileage").fill("50000");
  await panel.getByLabel("Price type").selectOption("sold");
  await click("Add listing");
  await click("Remove comparable 4");
  for (const [i, price] of [11000, 14600, 17000].entries()) {
    const row = panel.locator("section[aria-label]").nth(i);
    await source.nth(i).fill("Stock " + (i === 2 ? 1 : i));
    await row.getByLabel("Mileage").fill(String(50000 + 100 * i));
    await row.getByLabel("Price ($)").fill(String(price));
    await row
      .getByLabel("Observed on")
      .fill(new Date().toISOString().slice(0, 10));
  }
  await click("Estimate value");
  await page.getByText(/Use a unique source/).waitFor();
  await source.nth(2).fill("Stock 2");
  const lastTitle = panel.getByRole("combobox", { name: "Title" }).last();
  await lastTitle.selectOption("salvage");
  await click("Estimate value");
  await page.getByText(/Insufficient matches/).waitFor();
  await lastTitle.selectOption("clean");
  await navigate(page, "Dashboard");
  await navigate(page, "Market value");
  assert.equal(await source.nth(2).inputValue(), "Stock 2");
  await click("Estimate value");
  await panel.getByText("$14,600.00").waitFor();
  await panel.getByText(/Wide range/).waitFor();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("Use median as resale");
  await page.getByText(/Dealer sale median/).waitFor();
  assert.equal(await fields.nth(1).inputValue(), "14600.00");
  await click("Review deal");
  await page.getByText("Dealer sold median", { exact: true }).waitFor();
  if (reverse) {
    await page.getByText(/above this benchmark/).waitFor();
    await page.getByText(/Fixture commentary/).waitFor();
  }
  await page.locator(".advanced summary").press("Enter");
  await page.getByPlaceholder("Dealer-entered schedule").fill("Fixture");
  for (const [i, v] of [5, 1, 1, 10, 25, 100, 100, 365, 50, 20, 30].entries()) {
    await fields.nth(i + 8).fill(String(v));
  }
  await click(/^Save$/);
  await page.getByText("Evaluation saved").waitFor();
  assert(
    (await page.locator(".summary:visible").innerText()).includes("$14,265"),
  );
  await navigate(page, "Compare");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("checkbox").last().check();
  await page.locator("td").getByText("$14,065").waitFor();
  await page.getByRole("checkbox").first().uncheck();
  await navigate(page, "Dashboard");
  await click("Manual Honda");
  assert.equal(await fields.nth(8).inputValue(), "5");
  await navigate(page, "Saved");
  page.once("dialog", (d) => d.dismiss());
  await click("Record acquisition");
  page.once("dialog", (d) => d.accept());
  await click("Record acquisition");
  await page.getByText("Added to inventory").waitFor();
  await click("Files");
  await page.getByRole("button", { name: "Back to vehicle" }).click();
  await click("All inventory");
  await click("Manual Honda");
  await click("All inventory");
  await page.getByLabel("Search inventory").fill("not-a-vin");
  await page.getByText("No matching vehicles.").waitFor();
  await click("Clear filters");
  await page.getByLabel("Search inventory").fill("1HGCM");
  await filterStage("Needs inspection");
  await click("Manage vehicle");
  const signOff = page.getByRole("button", { name: "Mark ready for sale" });
  assert(await signOff.isDisabled());
  const inspect = async (outcome, notes) => {
    await click(/^Inspection$/);
    await page.getByLabel("Inspector or shop").fill("Fixture shop");
    await page.getByLabel("Inspection result").selectOption(outcome);
    await page.getByLabel("Findings").fill(notes);
  };
  await inspect("attention", "Bumper damage");
  const attachment = page.getByLabel(/Inspection report/);
  await attachment.setInputFiles({
    name: "invalid.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("wrong"),
  });
  await click("Record inspection");
  await page.getByText(/Attach a PDF/).waitFor();
  const pdf = Buffer.from("%PDF-1.4\n%%EOF");
  await attachment.setInputFiles({
    name: "shop.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await click("Record inspection");
  await page.getByText("Bumper damage").waitFor();
  const file = page.waitForEvent("download");
  await click("Download report #1");
  const { readFile } = await import("node:fs/promises");
  assert.deepEqual(await readFile(await (await file).path()), pdf);
  await studioChecks(page, reverse, pdf);
  await click("All inventory");
  await page.locator(".stockrow .carTile img").waitFor();
  await click("Manage vehicle");
  await click(/^Repair order$/);
  await page.getByLabel("Work description").fill("Replace bumper");
  await page.getByLabel("Estimated cost ($)").fill("950");
  await click("Create repair order");
  const revised = page.locator(".workshop .summary b");
  await revised.getByText("$255.00").waitFor();
  await page.getByLabel("Actual cost ($)").fill("600");
  await click("Complete repair #2");
  await page.getByText(/Repair completed #2/).waitFor();
  assert(await signOff.isDisabled());
  await click(/^Expense$/);
  await page.getByLabel("Expense description").fill("Additional detailing");
  await page.getByLabel("Additional cost ($)").fill("25");
  await click("Record expense");
  await revised.getByText("$310.00").waitFor();
  await inspect("pass", "Work verified");
  await click("Record inspection");
  await page.getByText("Work verified").waitFor();
  page.once("dialog", (d) => d.dismiss());
  await signOff.click();
  page.once("dialog", (d) => d.accept());
  await signOff.click();
  await revised.getByText("$580.00").waitFor();
  assert(
    await page
      .getByRole("button", { name: "Repair order", exact: true })
      .isDisabled(),
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("Refresh");
  await page.getByText("Inventory refreshed").waitFor();
  await click("All inventory");
  await filterStage("Ready for sale");
  await page.locator(".stockrow .carTile img").waitFor();
  await click(/^Evaluation$/);
  await fields.nth(1).fill("100");
  await click("Calculate scenarios");
  await page
    .getByText(/No viable bid/)
    .first()
    .waitFor();
  await page.getByText("Below profit target").waitFor();
  for (const resale of ["15111", "16222"]) {
    await fields.nth(1).fill(resale);
    await click(/^Save$/);
    await page.getByText("Evaluation saved").waitFor();
  }
  await crmChecks(page);
  await navigate(page, "Compare");
  const boxes = page.getByRole("checkbox");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  assert(await boxes.nth(2).isDisabled());
  assert.equal(await page.locator("thead th").count(), 4);
  await boxes.nth(0).uncheck();
  assert(await boxes.nth(2).isEnabled());
  await navigate(page, "Settings");
  const settings = ["2.25", "1.11", "20", "8.5", "14", "550"];
  await page.getByPlaceholder("Dealer-entered schedule").fill("West");
  for (const [i, v] of settings.entries()) await fields.nth(i).fill(v);
  await click("Save defaults");
  await page.getByText(/Defaults saved/).waitFor();
  await navigate(page, "New evaluation");
  await page.locator(".advanced summary").click();
  assert.equal(await page.getByLabel("Buyer fee (%)").inputValue(), "2.25");
  await navigate(page, "Analyze");
  await navigate(page, "Team");
  await click("Invite buyer");
  await page.getByText(/Single-use invitation/).waitFor();
  await navigate(page, "Team");
  await navigate(page, "Team");
  await page.getByText("Manage staff and invitations").click();
  await click("Refresh team");
  await page.getByText("Team refreshed.").waitFor();
  for (const label of [
    "Make buyer",
    "Make viewer",
    "Remove access",
    "Revoke invitation",
  ]) {
    page.once("dialog", (d) => d.accept());
    await click(label);
    const next = {
      "Make buyer": "Make viewer",
      "Make viewer": "Make buyer",
      "Remove access": "Staff · 0",
      "Revoke invitation": "Pending invitations · 0",
    };
    await page.getByText(next[label], { exact: true }).waitFor();
  }
  await click("Invite viewer");
  const message = page.getByText(/Single-use invitation/);
  const code = (await message.innerText()).split(" ").pop();
  await page.getByPlaceholder("Invitation code").fill(code);
  await click("Join by code");
  await message.waitFor({ state: "hidden" });
  await navigate(page, "Team");
  await page.getByPlaceholder("Invitation code").fill(code);
  await click("Join by code");
  await page.getByText(/Invalid or expired invitation/).waitFor();
  await page
    .getByPlaceholder("Dealership name")
    .fill("Browser " + process.env.SMOKE_DEALER);
  await click("Create dealership");
  await page
    .locator("select[aria-label=Dealership] option:checked")
    .filter({ hasText: "Browser " + process.env.SMOKE_DEALER })
    .waitFor({ state: "attached" });
  await navigate(page, "Inventory");
  await click("Add vehicle");
  await click("Cancel");
  await click("Add vehicle");
  await page.getByLabel("Vehicle VIN").fill("5yj3e1ea7kf317000");
  await page.getByLabel("Vehicle description").fill("Owned Tesla");
  await page.getByLabel("Title type").selectOption("salvage");
  await page.getByLabel("Acquisition date").fill("2025-01-02");
  for (const [field, value] of [
    ["Purchase price ($)", "9000"],
    ["Expected resale ($)", "13000"],
    ["Other acquisition costs ($)", "500"],
    ["Repair allowance ($)", "800"],
  ]) {
    await page.getByLabel(field, { exact: true }).fill(value);
  }
  page.once("dialog", (d) => d.dismiss());
  await click("Save to inventory");
  page.once("dialog", (d) => d.accept());
  await click("Save to inventory");
  await page.getByText("Vehicle added to inventory").waitFor();
  await click("Manage vehicle");
  await revised.getByText("$2,700.00").waitFor();
  await click("All inventory");
  await click(/^Evaluation$/);
  await vin.fill("1HGCM82633A004352");
  await page.getByPlaceholder("Enter or decode").fill("Imported sedan");
  await click(/^Save$/);
  await page.getByText("Evaluation saved").waitFor();
  await navigate(page, "Inventory");
  await click("Import from acquisition");
  page.once("dialog", (d) => d.accept());
  await click("Imported sedan");
  await page.getByText("Vehicle added to inventory").waitFor();
  assert.equal(await page.locator(".stockrow").count(), 2);
  if (process.env.UI_CAPTURE)
    await page.screenshot({
      path: "/private/tmp/stock" + page.viewportSize().width + ".png",
    });
  for (const order of ["Oldest first", "Highest profit", "Newest first"])
    await page.getByLabel("Sort inventory").selectOption(order);
  page.once("dialog", (d) => d.dismiss());
  await click("Load demo inventory");
  page.once("dialog", (d) => d.accept());
  await click("Load demo inventory");
  await page.getByText(/Demo inventory loaded/).waitFor();
  assert.equal(await page.locator(".stockrow").count(), 4);
  if (process.env.UI_CAPTURE)
    await page.screenshot({
      path: "/private/tmp/demo" + page.viewportSize().width + ".png",
    });
  const models = ["Camry", "CR-V", "F-150", "CX-5"];
  const visibleModels = async () =>
    (await page.locator(".stockrow").allTextContents()).map((text) =>
      models.find((model) => text.includes(model)),
    );
  for (const [stage, expected] of [
    ["Needs inspection", ["Camry"]],
    ["In repair", ["CR-V"]],
    ["Awaiting sign-off", ["F-150"]],
    ["Ready for sale", ["CX-5"]],
    ["Reserved", []],
    ["All stages", models],
  ]) {
    await filterStage(stage);
    assert.deepEqual(await visibleModels(), expected, stage);
  }
  for (const [order, expected] of [
    ["Oldest first", [...models].reverse()],
    ["Highest profit", ["Camry", "CX-5", "CR-V", "F-150"]],
    ["Newest first", models],
  ]) {
    await page.getByLabel("Sort inventory").selectOption(order);
    assert.deepEqual(await visibleModels(), expected, order);
  }
  await filterStage("In repair");
  await click("Manage vehicle");
  await page
    .getByText(/Replace bumper and headlamp/)
    .first()
    .waitFor();
  await click("All inventory");
  await click("My inventory");
  assert.equal(await page.locator(".stockrow").count(), 2);
  await click("Demo inventory");
  assert.equal(await page.locator(".stockrow").count(), 4);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await navigate(page, "Dashboard");
  assert.equal(await page.locator(".metrics b").first().innerText(), "2");
  for (const role of ["BUYER", "VIEWER"]) {
    await page
      .getByLabel("Dealership", { exact: true })
      .selectOption(process.env["SMOKE_" + role]);
    await navigate(page, "CRM");
    await page.getByText("No leads yet.").waitFor();
    assert.equal(
      await page.getByRole("button", { name: "New lead" }).count(),
      role === "BUYER" ? 1 : 0,
    );
    await menu(page);
    assert.equal(
      await page.getByRole("button", { name: "Accounting" }).count(),
      0,
    );
    for (const name of ["Operations", "Showroom"])
      assert.equal(
        await page.getByRole("button", { name, exact: true }).count(),
        0,
      );
    await navigate(page, "Titles");
    await page
      .getByText(/In stock/)
      .first()
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Upload title PDF" }).count(),
      role === "VIEWER" ? 0 : 1,
    );
    await navigate(page, "Sales");
    await page.getByText("No matching deals.").waitFor();
    assert.equal(
      await page.getByRole("button", { name: "New deal" }).count(),
      role === "BUYER" ? 1 : 0,
    );
    if (role === "BUYER") {
      await click("New deal");
      await page.getByLabel("Sale vehicle").selectOption({ index: 1 });
      await click("Open CRM");
    }
    await navigate(page, "Settings");
    await page.getByText(/Only owners/).waitFor();
    await navigate(page, "Inventory");
    await page.getByRole("button", { name: "Manage vehicle" }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Add vehicle" }).count(),
      role === "BUYER" ? 1 : 0,
    );
    assert.equal(
      await page.getByRole("button", { name: "Load demo inventory" }).count(),
      0,
    );
    await click("Manage vehicle");
    if (role === "BUYER") {
      await inspect("attention", "Buyer inspection");
      await click("Record inspection");
      await page.getByText("Buyer inspection").waitFor();
    } else {
      await page.getByText("Read-only membership").waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Record inspection" }).count(),
        0,
      );
      assert.equal(await signOff.count(), 0);
      assert.equal(await page.getByText("Buyer inspection").count(), 0);
    }
    await click("Documents, photos & listing");
    await page.getByText("Document checklist").waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Upload document" }).count(),
      role === "BUYER" ? 1 : 0,
    );
    await click("Photos");
    assert.equal(
      await page.getByRole("button", { name: "Upload photos" }).count(),
      role === "BUYER" ? 1 : 0,
    );
    await click("Listing");
    assert.equal(
      await page.getByRole("button", { name: "Save draft" }).isDisabled(),
      role === "VIEWER",
    );
    await click("Back to vehicle");
    await navigate(page, "Analyze");
    if (role === "VIEWER")
      await page.getByText("Read-only membership").waitFor();
    else await page.getByRole("button", { name: "Review deal" }).waitFor();
  }
  await navigate(page, "Assistant");
  await page.getByText(/Review requires buyer/).waitFor();
  await page.reload();
  await page.getByLabel("Demo token").fill(process.env.LOCAL_DEMO_TOKEN);
  await click("Open workspace");
  await page
    .getByLabel("Dealership", { exact: true })
    .selectOption(process.env.SMOKE_DEALER);
  await navigate(page, "CRM");
  await page.locator(".crm .item").first().waitFor();
  assert.equal(await page.locator(".crm .item").count(), 2);
  await navigate(page, "Inventory");
  await click("Manage vehicle");
  await revised.getByText("$580.00").waitFor();
  await click("Documents, photos & listing");
  await click("Listing");
  assert.equal(
    await page.getByLabel("Listing description").inputValue(),
    "Rear camera. Contact us for a viewing.",
  );
  await page.locator(".studio img").waitFor();
  await click("Photos");
  await page
    .getByText(
      reverse
        ? "Cover · Interior · second.png"
        : "Cover · Interior · third.png",
    )
    .waitFor();
  await click("Back to vehicle");
  page.once("dialog", (d) => d.accept());
  await click("Reopen vehicle");
  await revised.getByText("$310.00").waitFor();
  assert(await signOff.isDisabled());
  await click("All inventory");
  await click(/^Evaluation$/);
  await click("Review comparables");
  if (reverse) {
    await page.getByRole("button", { name: "Use retail estimate" }).waitFor();
    await click("Detach");
    await page.getByText(/Benchmark detached/).waitFor();
  }
  assert.equal(await source.nth(2).inputValue(), "Stock 2");
  assert.equal(await panel.getByLabel("Price type").inputValue(), "sold");
  await navigate(page, "Analyze");
  await fields.nth(1).fill("12000");
  await page.getByText(/Dealer sale median/).waitFor({ state: "hidden" });
  await navigate(page, "Settings");
  await page.getByLabel("Buyer fee (%)").waitFor();
  assert.equal(await page.getByLabel("Buyer fee (%)").inputValue(), "2.25");
  assert.equal(
    await page.getByPlaceholder("Dealer-entered schedule").inputValue(),
    "West",
  );
  for (const [i, v] of settings.entries())
    assert.equal(await fields.nth(i).inputValue(), v);
  await inventoryChecks(page);
  await salesChecks(page);
  await accountingChecks(page);
  await titleChecks(page, pdf);
  await operationsChecks(page, reverse);
  await navigate(page, "Showroom");
  await page.getByText(/Second visitor/).click();
  await click("Create website lead");
  await page.getByText(/Website inquiries · 0/).waitFor();
  await navigate(page, "CRM");
  await page.getByRole("button", { name: /Second visitor/ }).click();
  await page
    .getByText("Can you confirm availability?", { exact: true })
    .waitFor();

  await navigate(page, "Settings");
  await page.getByText("Provider usage and limits").click();
  await click("Refresh usage");
  await page.getByText("Usage refreshed.").waitFor();
  const ai = page.getByLabel("Daily AI limit");
  await ai.fill("999999");
  assert(await ai.evaluate((n) => n.validity.rangeOverflow));
  await ai.fill("0");
  await page.getByLabel("Daily market lookup limit").fill("0");
  await click("Save usage limits");
  await page.getByText("Usage limits saved.").waitFor();
  await click("Refresh usage");
  await page.getByText("Usage refreshed.").waitFor();
  assert.equal(await ai.inputValue(), "0");
  assert.deepEqual(errors, []);
  await navigate(page, "Sign out");
  await page.getByLabel("Demo token").waitFor();
  console.log("Desktop and phone checks passed");
} finally {
  await browser.close();
}
