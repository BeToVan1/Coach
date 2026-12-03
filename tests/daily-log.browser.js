import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("daily log saves manual sets and meals, handles partial macros and keeps dates separate", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator("#nav-log").click();
  const form = page.getByRole("dialog");
  const save = form.getByRole("button", { name: "Save", exact: true });
  await page.locator("#add-workout").click();
  await form.getByLabel("Exercise").fill("Pull-up");
  await form.getByLabel("Reps").fill("5");
  await form.getByLabel("Weight").fill("2.5");
  await form.getByLabel("Unit").selectOption("kg");
  await save.click();
  assert.match(
    await page.locator("#workout-list").innerText(),
    /5 reps · 2.5 kg/,
  );
  await page.locator("#add-meal").click();
  await form.getByLabel("Meal or food").fill("Breakfast");
  await save.click();
  assert.match(await form.getByRole("alert").innerText(), /at least one macro/);
  await form.getByLabel("Protein").fill("10.5");
  await save.click();
  assert.match(await page.locator("#macro-totals").innerText(), /10.5 g/);
  assert.equal(await page.locator("#nutrition-total").innerText(), "— kcal");
  await page.locator("#add-meal").click();
  await form.getByLabel("Meal or food").fill("Lunch");
  await form.getByLabel("Calories").fill("400");
  await form.getByLabel("Protein").fill("23.5");
  await save.click();
  assert.match(await page.locator("#macro-totals").innerText(), /34 g/);
  await page.locator("#log-prev").click();
  assert.match(await page.locator("#workout-list").innerText(), /No sets/);
  assert.match(await page.locator("#meal-list").innerText(), /No meals/);
  await page.reload();
  await page.locator("#nav-log").click();
  assert.equal(await page.locator("#nutrition-total").innerText(), "400 kcal");
  await page.getByRole("button", { name: "Edit Lunch" }).click();
  await form.getByLabel("Calories").fill("420");
  await save.click();
  assert.equal(await page.locator("#nutrition-total").innerText(), "420 kcal");
  await page.getByRole("button", { name: "Edit Breakfast" }).click();
  page.once("dialog", (d) => d.accept());
  await page.locator("#delete-entry").click();
  assert.match(await page.locator("#macro-totals").innerText(), /23.5 g/);
  assert.equal(await page.locator("#meal-list li").count(), 1);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
});
