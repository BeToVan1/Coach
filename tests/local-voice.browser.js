import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("a speech-service network error recovers locally and spoken audio starts a set", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const external = [];
  await page.route(/^https?:/, (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onerror({ error: "network" });
      }
      abort() {
        this.onend();
      }
    };
    const getMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      if (!options.audio) return getMedia(options);
      const audio = new AudioContext({ sampleRate: 16000 });
      await audio.resume();
      const mic = audio.createMediaStreamDestination();
      window.micTrack = mic.stream.getAudioTracks()[0];
      window.speakFixture = async (bytes) => {
        const source = audio.createBufferSource();
        source.buffer = await audio.decodeAudioData(
          Uint8Array.from(bytes).buffer,
        );
        source.connect(mic);
        source.start(audio.currentTime + 0.25);
      };
      return mic.stream;
    };
  });
  await page.goto(origin);
  await page.getByRole("button", { name: "Enable voice" }).click();
  await page
    .getByText("Listening on this device for “Hey Coach”.", { exact: true })
    .waitFor({ timeout: 60000 });
  const speech = await readFile(
    new URL("./fixtures/start-power-clean.ogg", import.meta.url),
  );
  const meal = await readFile(
    new URL("./fixtures/log-lunch.ogg", import.meta.url),
  );
  await page.evaluate((bytes) => window.speakFixture(bytes), [...meal]);
  await page.waitForFunction(
    () =>
      document
        .querySelector("#log-message")
        .textContent.includes("Lunch logged"),
    null,
    { timeout: 20000 },
  );
  assert.match(
    await page.locator("#log-message").innerText(),
    /400 kcal · 28 g protein/,
  );
  await page.waitForFunction(
    () => document.querySelector("#speech-status").textContent === "",
  );
  await page.evaluate((bytes) => window.speakFixture(bytes), [...speech]);
  await page.locator("#stop").waitFor({ timeout: 15000 });
  assert.equal(await page.locator("#exercise").inputValue(), "power-clean");
  await page.getByRole("button", { name: "Turn voice off" }).click();
  assert.equal(await page.evaluate(() => window.micTrack.readyState), "ended");
  assert.deepEqual(external, []);
});
