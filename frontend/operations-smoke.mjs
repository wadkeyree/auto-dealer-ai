import { navigate } from "./navigation-smoke.mjs";
import assert from "node:assert/strict";
export async function operationsChecks(page, reverse) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const wait = (text) =>
    page.getByText(text, { exact: true }).first().waitFor();
  const yes = () => page.once("dialog", (d) => d.accept());
  await navigate(page, "CRM");
  for (const name of ["North", "South"]) {
    await click("New lead");
    await page.getByLabel("Customer name").fill("Fixture " + name);
    await page.getByLabel("Email address").fill(name + "@example.org");
    await click("Save lead");
    await wait("Lead created");
    await click("Pipeline");
  }
  await navigate(page, "Operations");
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
  await click("Refresh register");
  await wait("Register refreshed.");
  await page.getByText("Add reminder").click();
  for (const outcome of ["Completed", "Canceled"]) {
    const label = "Renewal " + outcome;
    await page
      .getByLabel("Reminder type")
      .selectOption(outcome === "Completed" ? "Dealer license" : "Insurance");
    await page.getByLabel("Jurisdiction").fill("Texas");
    await page.getByLabel("Reminder description").fill(label);
    await page.getByLabel("Responsible person").fill("Manager");
    await page.getByLabel("Due date").fill("2025-05-01");
    await click("Save reminder");
    await page.getByText("2025-05-01 · " + label + " · Overdue").click();
    await page.getByLabel("Resolution").selectOption(outcome);
    await page
      .getByLabel("Evidence reference or cancellation reason")
      .fill("Reference " + outcome);
    yes();
    await click("Close reminder");
    await wait("0 overdue · 0 due within 30 days");
  }
  await page.getByText("Closed reminders").click();
  await wait("Reference Completed");
  await wait("Reference Canceled");
  await page.getByText(/Activity log · latest/).click();
  await page.getByLabel("Filter activity").fill("reminder");
  await page
    .getByText(/reminder Completed/)
    .first()
    .waitFor();
  console.log("Owner operations and compliance passed");
}
