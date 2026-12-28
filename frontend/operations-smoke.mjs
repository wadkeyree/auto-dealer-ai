import assert from "node:assert/strict";
export async function operationsChecks(page, reverse) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const wait = (text) =>
    page.getByText(text, { exact: true }).first().waitFor();
  const yes = () => page.once("dialog", (d) => d.accept());
  await click("CRM");
  for (const name of ["North", "South"]) {
    await click("New lead");
    await page.getByLabel("Customer name").fill("Fixture " + name);
    await page.getByLabel("Email address").fill(name + "@example.org");
    await click("Save lead");
    await wait("Lead created");
    await click("Pipeline");
  }
  await click("Operations");
  await click("Refresh operations");
  await wait("Queue refreshed.");
  for (const k of ["Sales", "Bank", "Titles"])
    await page.getByLabel(k + " suggestions").check();
  await click("Save rules");
  await wait("Rules saved.");
  await wait("Awaiting decision · 2");
  if (reverse) {
    yes();
    await click("Generate AI brief");
    await wait("simulated · Fixture listing text");
  }
  yes();
  await page.getByRole("button", { name: "Dismiss proposal" }).first().click();
  await wait("Awaiting decision · 1");
  yes();
  await click("Approve action");
  await wait("No pending proposals.");
  await page.getByText("Decision history · latest 100").click();
  await wait("operations approved");
  await wait("operations dismissed");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log("Owner operations passed");
}
