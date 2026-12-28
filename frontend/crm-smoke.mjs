import { navigate } from "./navigation-smoke.mjs";
import assert from "node:assert/strict";

export async function crmChecks(page) {
  const crm = page.locator(".crm");
  const label = (name) => crm.getByLabel(name);
  const click = (name) =>
    crm
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const wait = (text) => crm.getByText(text, { exact: true }).first().waitFor();
  const fits = async () =>
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await navigate(page, "CRM");
  await wait("No leads yet.");
  await click("New lead");
  await label("Customer name").fill("Demo Prospect");
  await click("Save lead");
  await wait("Enter a phone or email.");
  await label("US phone").fill("123");
  await click("Save lead");
  await wait("Enter a ten-digit US phone number.");
  await label("US phone").fill("(512) 555-0199");
  await label("Email address").fill("demo@example.org");
  await label("Lead source").selectOption("Website");
  await label("Vehicle of interest").selectOption({ index: 1 });
  await label("Initial inquiry").fill("Interested in Honda");
  await click("Save lead");
  await wait("Interested in Honda");
  await crm.getByText("Follow-up drafts").click();
  assert((await label("Email draft").inputValue()).includes("Demo Prospect"));
  await label("SMS draft").fill("Edited draft");
  await crm.getByText("Follow-up drafts").click();
  await click("Edit contact");
  await click("Cancel edit");
  await click("Edit contact");
  await label("Customer name").fill("Demo Customer");
  await click("Save contact");
  await wait("Customer updated");
  await click("Pipeline");
  await crm.getByText("Lead sources and follow-up planning").click();
  await wait("0 of 1 won · 0%");
  page.once("dialog", (d) => d.accept());
  await click("Schedule listed follow-ups");
  await wait("Follow-ups scheduled");
  await click(/Demo Customer/);
  page.once("dialog", (d) => d.accept());
  await click("Cancel item");
  await wait("Scheduled item canceled");
  await label("Pipeline stage").selectOption("Qualified");
  await click("Update lead");
  await wait("Pipeline updated");
  await label("Interaction").selectOption("Call");
  await label("Contact notes").fill("Discussed availability");
  await click("Log interaction");
  await wait("Discussed availability");
  await label("Activity type").selectOption("Test drive");
  await label("Local date and time").fill("2020-01-01T10:00");
  await click("Schedule item");
  await wait("Choose a future date and time.");
  const day = String(new Date().getFullYear() + 1) + "-03-18T10:";
  await label("Local date and time").fill(day + "00");
  await label("Agenda").fill("Morning drive");
  await click("Schedule item");
  await wait("Scheduled");
  await label("Activity type").selectOption("Visit");
  await label("Local date and time").fill(day + "10");
  await click("Schedule item");
  await wait("This customer or vehicle has an overlapping appointment.");
  await label("Pipeline stage").selectOption("Won");
  await click("Update lead");
  await wait(
    "Complete or cancel scheduled items before closing or changing vehicles.",
  );
  await click(/^Schedule \(/);
  await wait("Morning drive");
  await click("Open lead");
  await click("Mark complete");
  await wait("Scheduled item completed");
  await label("Activity type").selectOption("Follow-up");
  await label("Local date and time").fill(day + "30");
  await click("Schedule item");
  await wait("Scheduled");
  page.once("dialog", (d) => d.dismiss());
  await click("Cancel item");
  page.once("dialog", (d) => d.accept());
  await click("Cancel item");
  await wait("Scheduled item canceled");
  await label("Pipeline stage").selectOption("Won");
  await click("Update lead");
  await wait("Pipeline updated");
  assert.equal(await label("Activity type").count(), 0);
  await fits();
  await click("Pipeline");
  await label("Find leads").fill("nothing");
  await wait("No matching leads.");
  await label("Find leads").fill("1HGCM");
  await label("Filter by stage").selectOption("Won");
  await click(/Demo Customer/);
  await click("New lead");
  await label("Customer record").selectOption({ index: 1 });
  await click("Save lead");
  await wait("Lead created");
  await click(/Manual Honda/);
  await wait("Discussed availability");
  await click("Pipeline");
  await click("Refresh CRM");
  await wait("Pipeline refreshed");
  await fits();
  console.log("CRM workflow passed");
}
