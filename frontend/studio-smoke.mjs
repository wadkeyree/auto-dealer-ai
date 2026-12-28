import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function studioChecks(page, reverse, pdf) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const wait = (text) =>
    page.getByText(text, { exact: true }).first().waitFor();
  const studio = "Documents, photos & listing";
  const fits = async () =>
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await click(studio);
  await wait("Report on file in vehicle history");
  await page.getByLabel("Document type").selectOption("Title");
  await page.getByLabel("Choose PDF").setInputFiles({
    name: "title.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await click("Upload document");
  await wait("title.pdf");
  const download = page.waitForEvent("download");
  await click("Download title.pdf");
  assert.deepEqual(await readFile(await (await download).path()), pdf);
  page.once("dialog", (d) => d.dismiss());
  await click("Remove title.pdf");
  await wait("title.pdf");
  page.once("dialog", (d) => d.accept());
  await click("Remove title.pdf");
  await wait("File removed");
  await fits();
  await click("Photos");
  const files = page.getByLabel("Choose photos");
  await files.setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  });
  await click("Upload photos");
  await page.getByText(/Stopped at bad.png/).waitFor();
  const buffer = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 60;
      c.getContext("2d").fillRect(0, 0, 80, 60);
      return c.toDataURL().split(",")[1];
    }),
    "base64",
  );
  await page.getByLabel("Photo category").selectOption("Interior");
  await files.setInputFiles(
    ["first.png", "second.png", "third.png"].map((name) => ({
      name,
      buffer,
      mimeType: "image/png",
    })),
  );
  await click("Upload photos");
  await wait("3 uploaded");
  await wait("Cover · Interior · first.png");
  await click("Preview first.png");
  await page.locator(".fullphoto img").waitFor();
  if (reverse) {
    page.once("dialog", (d) => d.dismiss());
    await click("Review photo with AI");
    page.once("dialog", (d) => d.accept());
    await click("Review photo with AI");
    await wait("Simulated · Fixture photo review. Check panel alignment.");
  } else
    assert.equal(
      await page.getByRole("button", { name: "Review photo with AI" }).count(),
      0,
    );
  await click("Close preview");
  await click("Make cover second.png");
  await wait("Cover · Interior · second.png");
  await click("Earlier first.png");
  await wait("Cover · Interior · first.png");
  await click("Later first.png");
  await wait("Cover · Interior · second.png");
  if (!reverse) {
    // Keep the drag endpoints on screen together. Narrow screens stack the cards.
    const previous = page.viewportSize();
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.locator(".sidePanel").waitFor();
    const cards = page.locator('.gallery article[draggable="true"]');
    await cards.last().locator("img").waitFor();
    await page
      .locator(".gallery")
      .evaluate((gallery) => gallery.scrollIntoView({ block: "center" }));
    await cards.last().dragTo(cards.first(), { steps: 12 });
    await wait("Cover · Interior · third.png");
    await page.setViewportSize(previous);
  }
  const image = page.waitForEvent("download");
  await click("Download first.png");
  assert.equal(
    (await readFile(await (await image).path())).readUInt16BE(),
    65496,
  );
  page.once("dialog", (d) => d.accept());
  await click("Remove first.png");
  await wait("File removed");
  assert.equal(await page.locator(".gallery article").count(), 2);
  await fits();
  await click("Listing");
  await page.getByLabel("Listing mileage").fill("51000");
  await page.getByLabel("Asking price ($)").fill("15500");
  await page.getByLabel("Verified features").fill("Rear camera");
  await page.getByLabel("Condition and disclosures").fill("Bumper replaced");
  await click("Save draft");
  await wait("Write or generate a description first.");
  if (reverse) {
    page.once("dialog", (d) => d.accept());
    await click("Generate with AI");
    await wait("AI draft generated. Check every claim.");
    assert.equal(
      await page.getByLabel("Listing description").inputValue(),
      "Fixture listing text",
    );
  }
  for (const name of [
    "Dealer website",
    "Craigslist",
    "AutoTrader",
    "Cars.com",
    "Facebook Marketplace",
  ]) {
    await page.getByLabel("Marketplace").selectOption(name);
    if (await page.getByLabel("Listing description").inputValue())
      page.once("dialog", (d) => d.accept());
    await click("Generate template");
    await wait("Template generated. Review before saving.");
    assert(
      (await page.getByLabel("Listing description").inputValue()).includes(
        "Rear camera",
      ),
    );
  }
  await page
    .getByLabel("Listing description")
    .fill("Rear camera. Contact us for a viewing.");
  await click("Save draft");
  await wait("Listing draft saved");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (s) => (window.testAd = s) },
    }),
  );
  await click("Copy saved listing");
  await wait("Listing copied");
  const copy = await page.evaluate(() => window.testAd);
  for (const part of [
    "Manual Honda",
    "$15,500.00",
    "51,000 miles",
    "Bumper replaced",
    "Clean title reported",
  ])
    assert(copy.includes(part), part);
  await fits();
  await click("Documents");
  await click("Back to vehicle");
  console.log("Studio workflow passed");
}
