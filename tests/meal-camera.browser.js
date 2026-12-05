import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("food camera releases its track, reviews a portion and saves only on confirmation", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await page.goto(server.resolvedUrls.local[0] + "?view=log");
  await page.locator("#add-meal").click();
  await page.locator("#food-estimator summary").click();
  await page.locator("#food-camera").click();
  await page.locator("#food-snap").waitFor();
  const track = await page
    .locator("#food-live")
    .evaluateHandle((v) => v.srcObject.getVideoTracks()[0]);
  await page.locator("#food-snap").click();
  assert.equal(await track.evaluate((t) => t.readyState), "ended");
  await page.waitForFunction(() =>
    /Check the suggested dish|No clear dish/.test(
      document.querySelector("#food-status").textContent,
    ),
  );
  await page.locator("#food-query").fill("banana");
  await page.locator("#food-match").selectOption({ label: "Banana, raw" });
  await page.locator("#food-grams").fill("90");
  await page.locator("#apply-food").click();
  assert.match(await page.locator("#meal-list").innerText(), /No meals/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  assert.match(
    await page.locator("#meal-list").innerText(),
    /Banana, raw[\s\S]*90 g/,
  );
});
