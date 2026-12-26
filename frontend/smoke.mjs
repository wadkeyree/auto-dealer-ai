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
    await page.route("**/api/v1/**", async (route) => {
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
  const click = (name) => page.getByRole("button", { name }).first().click();
  await click("Open workspace");
  await page.getByLabel("Dealership").selectOption(process.env.SMOKE_DEALER);
  if (reverse) await page.getByTitle("Theme").tap();
  await click("Dashboard");
  await page.getByText(/Save a manual evaluation/).waitFor();
  await click("Inventory");
  await page.getByText(/Record an acquired/).waitFor();
  await click("Vehicle intelligence");
  await page.getByPlaceholder("17-character VIN").fill("1HGCM82633A004352");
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
  await click("Sample lots");
  await click("Honda Accord");
  await click("Calculate scenarios");
  await page.locator(".summary b").getByText("$1,500").waitFor();
  await click("Review deal");
  await page.getByText("Acquisition review").waitFor();
  await click("Assistant");
  await page.getByText(/Verify title history/).waitFor();
  await click("Open current deal");
  await click(/^Save$/);
  await page.getByText("Evaluation saved").waitFor();
  if (reverse) await click("Theme");
  await page.setViewportSize(reverse ? desktop : phone);
  await click("Theme");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("Saved");
  await click("Honda Accord");
  assert.equal(
    await page.getByPlaceholder("17-character VIN").inputValue(),
    "1HGCM82633A004352",
  );
  await page.locator(".dark").waitFor();
  await click("Theme");
  await page.locator(".dark").waitFor({ state: "detached" });
  if (reverse) await click("Theme");
  await click("Sample lots");
  await click("Tesla Model 3");
  await click("Review deal");
  await page.getByText(/Confirm rebuild eligibility/).waitFor();
  await page.getByText(/Simulated history/).waitFor();
  await click("New evaluation");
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
    await click("Market value");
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
  await click("Dashboard");
  await click("Market value");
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
  await click("Compare");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("checkbox").last().check();
  await page.locator("td").getByText("$14,065").waitFor();
  await page.getByRole("checkbox").first().uncheck();
  await click("Dashboard");
  await click("Manual Honda");
  assert.equal(await fields.nth(8).inputValue(), "5");
  await click("Saved");
  page.once("dialog", (d) => d.dismiss());
  await click("Record acquisition");
  page.once("dialog", (d) => d.accept());
  await click("Record acquisition");
  await page.getByText("Added to inventory").waitFor();
  await click("Manual Honda");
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
  await click("Compare");
  const boxes = page.getByRole("checkbox");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  assert(await boxes.nth(2).isDisabled());
  assert.equal(await page.locator("thead th").count(), 4);
  await boxes.nth(0).uncheck();
  assert(await boxes.nth(2).isEnabled());
  await click("Settings");
  const settings = ["2.25", "1.11", "20", "8.5", "14", "550"];
  await page.getByPlaceholder("Dealer-entered schedule").fill("West");
  for (const [i, v] of settings.entries()) await fields.nth(i).fill(v);
  await click("Save defaults");
  await page.getByText(/Defaults saved/).waitFor();
  await click("New evaluation");
  await page.locator(".advanced summary").click();
  assert.equal(await page.getByLabel("Buyer fee (%)").inputValue(), "2.25");
  await click("Analyze");
  await click("Team");
  await click("Invite buyer");
  await page.getByText(/Single-use invitation/).waitFor();
  await click("Team");
  await click("Team");
  await click("Invite viewer");
  const message = page.getByText(/Single-use invitation/);
  const code = (await message.innerText()).split(" ").pop();
  await page.getByPlaceholder("Invitation code").fill(code);
  await click("Join by code");
  await message.waitFor({ state: "hidden" });
  await click("Team");
  await page.getByPlaceholder("Invitation code").fill(code);
  await click("Join by code");
  await page.getByText(/Invalid or expired invitation/).waitFor();
  await page
    .getByPlaceholder("Dealership name")
    .fill("Browser " + process.env.SMOKE_DEALER);
  await click("Create dealership");
  await page
    .getByText("Browser " + process.env.SMOKE_DEALER + " / WORKSPACE")
    .waitFor();
  for (const role of ["BUYER", "VIEWER"]) {
    await page
      .getByLabel("Dealership", { exact: true })
      .selectOption(process.env["SMOKE_" + role]);
    await click("Settings");
    await page.getByText(/Only owners/).waitFor();
    await click("Analyze");
    if (role === "VIEWER")
      await page.getByText("Read-only membership").waitFor();
    else await page.getByRole("button", { name: "Review deal" }).waitFor();
  }
  await click("Assistant");
  await page.getByText(/Review requires buyer/).waitFor();
  await page.reload();
  await page.getByLabel("Demo token").fill(process.env.LOCAL_DEMO_TOKEN);
  await click("Open workspace");
  await page
    .getByLabel("Dealership", { exact: true })
    .selectOption(process.env.SMOKE_DEALER);
  await click("Inventory");
  await click("Manual Honda");
  await click("Review comparables");
  if (reverse) {
    await page.getByRole("button", { name: "Use retail estimate" }).waitFor();
    await click("Detach");
    await page.getByText(/Benchmark detached/).waitFor();
  }
  assert.equal(await source.nth(2).inputValue(), "Stock 2");
  assert.equal(await panel.getByLabel("Price type").inputValue(), "sold");
  await click("Analyze");
  await fields.nth(1).fill("12000");
  await page.getByText(/Dealer sale median/).waitFor({ state: "hidden" });
  await click("Settings");
  await page.getByLabel("Buyer fee (%)").waitFor();
  assert.equal(await page.getByLabel("Buyer fee (%)").inputValue(), "2.25");
  assert.equal(
    await page.getByPlaceholder("Dealer-entered schedule").inputValue(),
    "West",
  );
  for (const [i, v] of settings.entries())
    assert.equal(await fields.nth(i).inputValue(), v);
  assert.deepEqual(errors, []);
  await click("Sign out");
  await page.getByLabel("Demo token").waitFor();
  console.log("Desktop and phone checks passed");
} finally {
  await browser.close();
}
