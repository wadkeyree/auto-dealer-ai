import { navigate } from "./navigation-smoke.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function titleChecks(page, pdf) {
  const click = (name) =>
    page.getByRole("button", { name, exact: typeof name === "string" }).click();
  await navigate(page, "Titles");
  await click("Refresh titles");
  await page.getByText("Title records refreshed.").waitFor();
  await page.getByLabel("Find title by VIN").fill("zzz");
  await page.getByText("No matching vehicles.").waitFor();
  await page.getByLabel("Find title by VIN").fill("1hgcm");
  await page.getByLabel("Title PDF", { exact: true }).setInputFiles({
    name: "record.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await click("Upload title PDF");
  await page.getByText("Title PDF uploaded.").waitFor();
  const ev = page.waitForEvent("download");
  await click(/Download record.pdf/);
  assert.deepEqual(await readFile(await (await ev).path()), pdf);
  for (const [i, step] of [
    "Submit for review",
    "Request correction",
    "Submit for review",
    "Mark submitted PDF reviewed",
    "Record transfer",
  ].entries()) {
    if (!i)
      await page
        .getByLabel("Document for new submission")
        .selectOption({ index: 0 });
    await page.getByLabel("Review note").fill("Fixture note " + i);
    page.once("dialog", (d) => d.accept());
    await click(step);
    await page.getByText("Fixture note " + i, { exact: true }).waitFor();
  }
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log("Title workflow passed");
}
