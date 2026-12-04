import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { mergeChanges } from "../api/log.js";

test("Google claim imports the local journal and logout hides the owner's cache", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const key = "b".repeat(43),
    email = "athlete@example.org",
    records = {};
  let linked = false,
    signedIn = false;
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.google={accounts:{id:{initialize(opts){this.opts=opts},renderButton(el){const b=document.createElement('button');b.textContent='Sign in with Google';b.onclick=()=>this.opts.callback({credential:'verified-test-token'});el.append(b)},disableAutoSelect(){}}}}`,
    }),
  );
  await page.route("**/api/account", (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({
        json: { email: signedIn ? email : null, clientId: "test-client" },
      });
    const body = req.postDataJSON();
    if (body.action === "logout") {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    assert.equal(req.headers()["x-coach-account"], "1");
    assert.equal(body.credential, "verified-test-token");
    if (!linked && body.key !== key)
      return route.fulfill({ status: 409, json: { claim: true, email } });
    signedIn = linked = true;
    return route.fulfill({ json: { email } });
  });
  await page.route("**/api/log", (route) => {
    assert.ok(signedIn);
    assert.equal(route.request().headers()["x-coach-account"], "1");
    return route.fulfill({
      json: mergeChanges(records, route.request().postDataJSON().changes),
    });
  });
  await page.goto(server.resolvedUrls.local[0] + "?view=log");
  const meal = {
    id: "2c22bc9d-17dc-4c23-99ab-d24f15b5c4ff",
    kind: "meal",
    created: 1,
    day: await page.locator("#log-day").inputValue(),
    name: "Breakfast",
    kcal: 300,
  };
  await page.evaluate(
    (e) => localStorage.setItem("coach:log:v1:" + e.id, JSON.stringify(e)),
    meal,
  );
  await page.locator("#cloud-panel summary").click();
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await page.getByLabel("Original Coach access key").fill(key);
  await page.getByRole("button", { name: "Link this Google account" }).click();
  await page.getByText(/^Synced ·/).waitFor();
  assert.deepEqual(records[meal.id].entry, meal);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForFunction(() => !localStorage.getItem("coach:cloud:google"));
  assert.doesNotMatch(
    await page.locator("#meal-list").innerText(),
    /Breakfast/,
  );
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await page.getByText(/^Synced ·/).waitFor();
  assert.match(await page.locator("#meal-list").innerText(), /Breakfast/);
});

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
    await p.route("**/api/account", (route) =>
      route.fulfill({ json: { clientId: null, email: null } }),
    );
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
    await p.getByLabel("Coach access key", {exact:true}).fill(key);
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
