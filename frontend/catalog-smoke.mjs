import { navigate } from "./navigation-smoke.mjs";
import assert from "node:assert/strict";
export async function catalogChecks(page) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const yes = () => page.once("dialog", (d) => d.accept());
  await navigate(page, "Showroom");
  await click("Refresh showroom");
  await page.getByText("Refreshed.", { exact: true }).waitFor();
  yes();
  await click("Publish listing");
  await page.getByText(/Live · latest/).waitFor();
  await click("Withdraw listing");
  await page.getByText("Private draft").waitFor();
  yes();
  await click("Publish listing");
  await page.getByText(/Live · latest/).waitFor();
  yes();
  const response = page.waitForResponse((r) =>
    r.url().includes("/catalog/vehicles/"),
  );
  await click("Republish listing");
  assert.equal((await response).status(), 200);
  const popup = page.context().waitForEvent("page");
  await page.getByText("Open public showroom").click();
  const site = await popup;
  site.setDefaultTimeout(10000);
  const query = site.getByLabel("Search by vehicle");
  await query.fill("zzz");
  await site.getByText("No matching vehicles.").waitFor();
  await query.fill("Honda");
  await site.getByText("Manual Honda", { exact: true }).waitFor();
  assert(
    await site.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await site.getByText("Ask about this vehicle").click();
  await site.getByLabel("Your name").fill("Showroom visitor");
  await site.getByLabel("Your email").fill("visitor@example.org");
  await site.getByLabel("Question").fill("Can I schedule a visit?");
  await site.getByRole("button", { name: "Send inquiry" }).click();
  await site.getByText("Inquiry received by the dealership.").waitFor();
  await site.reload();
  await site.getByText("Ask about this vehicle").click();
  await site.getByLabel("Your name").fill("Second visitor");
  await site.getByLabel("Your email").fill("second@example.org");
  await site.getByLabel("Question").fill("Can you confirm availability?");
  await site.getByRole("button", { name: "Send inquiry" }).click();
  await site.getByText("Inquiry received by the dealership.").waitFor();
  await site.close();
  await click("Refresh showroom");
  await page.getByText(/Showroom visitor/).click();
  yes();
  await click("Dismiss inquiry");
  await page.getByText(/Website inquiries · 1/).waitFor();
  console.log("Public showroom and inquiry checks passed");
}
