import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { mergeChanges } from "../api/log.js";

test("two browser profiles import, refresh, resolve offline edits and sync deletion", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const records = {};
  const key = "z".repeat(43);
  const entry = {
    id: "c82057f3-b409-4beb-bf86-96522baa155a",
    created: 123,
    day: "2026-01-01",
    kind: "meal",
    name: "Lunch",
    kcal: 400,
  };
  const slot = "coach:log:v1:" + entry.id;
  async function device() {
    const context = await browser.newContext();
    const p = await context.newPage();
    await p.route("**/api/log", (route) => {
      const req = route.request();
      const headers = {
        "access-control-allow-origin": new URL(server.resolvedUrls.local[0])
          .origin,
        "access-control-allow-headers": "Authorization,Content-Type",
        "access-control-allow-methods": "POST,OPTIONS",
      };
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      if (req.headers().authorization !== "Bearer " + key)
        return route.fulfill({ status: 401, headers });
      const result = mergeChanges(records, req.postDataJSON().changes);
      return route.fulfill({ json: result, headers });
    });
    await p.goto(server.resolvedUrls.local[0] + "?view=log");
    await p.locator("#cloud-panel summary").click();
    return p;
  }
  async function connect(p) {
    await p.getByLabel("Coach access key").fill(key);
    await p.getByRole("button", { name: "Connect and sync" }).click();
    await p.getByText(/^Synced ·/).waitFor();
  }
  const a = await device(),
    b = await device();
  await a.evaluate(
    ([s, e]) => localStorage.setItem(s, JSON.stringify(e)),
    [slot, entry],
  );
  await connect(a);
  await connect(b);
  assert.equal(
    await b.evaluate((s) => JSON.parse(localStorage.getItem(s)).kcal, slot),
    400,
  );
  async function edit(p, kcal) {
    await p.evaluate(
      ([s, k]) => {
        const e = JSON.parse(localStorage.getItem(s));
        e.kcal = k;
        localStorage.setItem(s, JSON.stringify(e));
      },
      [slot, kcal],
    );
  }
  await edit(b, 450);
  await edit(a, 500);
  await a.locator("#cloud-refresh").click();
  await a.waitForFunction(() =>
    document.querySelector("#cloud-status").textContent.startsWith("Synced"),
  );
  await b.locator("#cloud-refresh").click();
  await b.locator("#cloud-use-online").waitFor();
  await b.locator("#cloud-use-online").click();
  assert.equal(
    await b.evaluate((s) => JSON.parse(localStorage.getItem(s)).kcal, slot),
    500,
  );
  await a.evaluate((s) => localStorage.removeItem(s), slot);
  await a.locator("#cloud-refresh").click();
  await a.waitForFunction(() =>
    document.querySelector("#cloud-status").textContent.startsWith("Synced"),
  );
  await b.locator("#cloud-refresh").click();
  await b.waitForFunction((s) => !localStorage.getItem(s), slot);
});
