import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("changing exercise keeps the capture panels and preview the same size", async (t) => {
  const server = process.env.COACH_LAYOUT_URL
    ? null
    : await preview({ preview: { host: "127.0.0.1", port: 0 } });
  if (server) t.after(() => server.close());
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(process.env.COACH_LAYOUT_URL ?? server.resolvedUrls.local[0]);
  const selector = page.locator("#exercise");
  const options = await selector
    .locator("option")
    .evaluateAll((items) => items.map((item) => item.value));

  for (const view of ["setup", "record"]) {
    if (view === "record") {
      await page.locator("#camera").click();
      await page.locator("#record").waitFor();
    }
    for (const width of [1280, 800, 600, 580, 375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      let baseline;
      for (const exercise of options) {
        await selector.selectOption(exercise);
        const boxes = await Promise.all(
          [
            ".media",
            "#setup-panel",
            "#stage",
            view === "record" ? "#record" : "#camera",
          ].map((id) => page.locator(id).boundingBox()),
        );
        const sizes = boxes.map(({ width, height }) => [
          Math.round(width),
          Math.round(height),
        ]);
        assert.deepEqual(
          sizes[0],
          sizes[1],
          `${view} panels should match at ${width}px`,
        );
        baseline ??= sizes;
        assert.deepEqual(
          sizes,
          baseline,
          `${exercise} should preserve the ${view} layout at ${width}px`,
        );
        const hint = page.locator("#setup p:visible");
        assert.equal(await hint.count(), 1);
        assert.equal(
          await selector.getAttribute("aria-describedby"),
          await hint.getAttribute("id"),
        );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
    }
  }
});
