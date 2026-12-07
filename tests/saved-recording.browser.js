import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("mixed exercise sets support native replay, decoder fallback and voice controls", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--enable-unsafe-swiftshader",
    ],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const spokenRequests = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/coach-voice/")) spokenRequests.push(path);
  });
  const quiet = () =>
    page.waitForFunction(
      () => document.querySelector("#speech-status").textContent === "",
    );
  // Supply recognition results deterministically. Audio transcription belongs to the browser.
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onstart();
        window.say = (transcript) =>
          this.onresult({
            resultIndex: 0,
            results: [{ isFinal: true, 0: { transcript } }],
          });
      }
      abort() {
        this.onend();
      }
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: "Open camera" }).click();
  await page.getByRole("button", { name: "Start set" }).click();
  const started = await page
    .locator("#video")
    .evaluate((video) => video.currentTime);
  await page.waitForFunction(
    (start) => document.querySelector("video").currentTime >= start + 1.5,
    started,
  );
  await page.getByRole("button", { name: "End set" }).click();
  const ready = page.getByText("Set feedback ready.", { exact: true });
  await ready.waitFor({ timeout: 60000 });

  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save clip" }).click();
  const download = await downloading;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const original = Buffer.concat(chunks);
  assert.ok(original.length > 0);

  // General review works without a pose model and keeps the recording's frame rate.
  let modelRequests = 0;
  await page.route("**/pose.task", (route) => {
    modelRequests++;
    return route.abort();
  });
  await page.getByRole("button", { name: "Next set", exact: true }).click();
  await page.locator("#exercise").selectOption("other");
  await page.locator("#file").setInputFiles({
    name: "lift.webm",
    mimeType: "video/webm",
    buffer: original,
  });
  await page.getByRole("heading", { name: "Other exercise replay" }).waitFor();
  await page.getByText("Manual set ready.", { exact: true }).waitFor();
  assert.ok(await page.locator("#video").isVisible());
  await page.locator("#mark").click();
  assert.equal(await page.locator("#summary").textContent(), "1 rep marked.");
  await page.locator("#log-reviewed").click();
  assert.equal(
    await page.getByLabel("Reps", { exact: true }).inputValue(),
    "1",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit logged set" }).click();
  await page.locator("#cancel-entry").click();
  await page.locator("#nav-log").click();
  assert.equal(
    await page.locator("#workout-total").textContent(),
    "1 set · 1 rep",
  );
  assert.match(
    await page.locator("#workout-list").innerText(),
    /Other exercise/,
  );
  await page.locator("#nav-feedback").click();
  assert.equal(modelRequests, 0);
  assert.ok(await page.locator("#observation").isHidden());
  await page.getByText("Coaching details", { exact: true }).click();
  assert.ok(await page.locator("#observation").isVisible());
  assert.match(
    await page.locator("#observation").innerText(),
    /manual markers/,
  );
  await page.locator("#nav-setup").click();
  await page.locator("#nav-feedback").click();
  assert.equal(await page.locator("#markers button").count(), 1);
  await page.unroute("**/pose.task");
  await page.getByRole("button", { name: "Next set", exact: true }).click();
  await page.locator("#exercise").selectOption("squat");

  // Loading a blob as a video fails, while FFmpeg still gets the original bytes.
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLMediaElement.prototype,
      "src",
    );
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      ...descriptor,
      set(value) {
        descriptor.set.call(
          this,
          value.startsWith("blob:") ? "data:video/webm;base64,AA==" : value,
        );
      },
    });
  });
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open video" }).click();
  await (
    await choosing
  ).setFiles({
    name: download.suggestedFilename(),
    mimeType: "video/webm",
    buffer: original,
  });
  await page.locator("#frame-controls").waitFor();
  await ready.waitFor({ timeout: 60000 });
  assert.ok(
    await page.locator("#frame").evaluate((image) => image.naturalWidth > 0),
  );
  assert.match(await page.locator("#summary").textContent(), /complete reps/);
  await page.getByRole("button", { name: "Mark rep at playhead" }).click();
  await page.getByRole("button", { name: "Half speed" }).click();
  await page.getByRole("button", { name: "Rep 1", exact: true }).click();
  await page.waitForFunction(
    () => Number(document.querySelector("#frame-seek").value) > 0,
  );

  // Use the same workout page to import a push-up set and automatically analyze a power clean recording.
  await page.getByRole("button", { name: "Next set", exact: true }).click();
  await page.locator("#exercise").selectOption("push-up");
  await page.locator("#file").setInputFiles({
    name: "push-up.webm",
    mimeType: "video/webm",
    buffer: original,
  });
  await page.getByRole("heading", { name: "Push-up replay" }).waitFor();
  await ready.waitFor({ timeout: 60000 });
  assert.match(await page.locator("#summary").textContent(), /Arm unclear/);
  assert.deepEqual(spokenRequests, []);
  // Manual playback works before enabling the microphone.
  await page.getByRole("button", { name: "Hear cue" }).click();
  await page.getByRole("button", { name: "Stop cue" }).waitFor();
  await quiet();
  assert.equal(spokenRequests.at(-1), "/coach-voice/arm-view.mp3");
  await page.getByRole("button", { name: "Enable voice" }).click();
  await page.evaluate(() => window.say("start a power clean set"));
  assert.equal(await page.locator("#exercise").inputValue(), "push-up");
  await page.evaluate(() => window.say("Hey Coach, start a power clean set."));
  await page.locator("#stop").waitFor();
  await page.evaluate(() => window.say("Hey Coach, end set"));
  assert.ok(
    await page.locator("#stop").isVisible(),
    "Ignore recognition during the spoken recording confirmation",
  );
  await quiet();
  assert.equal(spokenRequests.at(-1), "/coach-voice/recording.mp3");
  assert.equal(await page.locator("#exercise").inputValue(), "power-clean");
  await page.waitForFunction(
    () => document.querySelector("video").currentTime > 0.5,
  );
  await page.evaluate(() => window.say("end set"));
  assert.ok(await page.locator("#stop").isVisible());
  await page.evaluate(() => window.say("Hey Coach."));
  assert.match(await page.locator("#voice-status").innerText(), /your command/);
  await page.evaluate(() => window.say("end set"));
  await ready.waitFor();
  assert.equal(
    await page.locator("#review-title").innerText(),
    "Power clean replay",
  );
  assert.equal(await page.locator("#markers button").count(), 0);
  assert.ok(await page.locator("#overlay-control").isVisible());
  assert.ok(await page.locator("#cue").isHidden());
  assert.match(
    await page.locator("#coaching-title").innerText(),
    /wrist, knee and foot/,
  );
  assert.ok(await page.locator("#watch-cue").isHidden());
  assert.ok(await page.locator("#cue-frame").isHidden());
  assert.match(await page.locator("#summary").textContent(), /0 complete reps/);
  await quiet();
  assert.equal(spokenRequests.at(-1), "/coach-voice/clean-view.mp3");
  await page.evaluate(() => window.say("Hey Coach, repeat the cue"));
  await page.getByRole("button", { name: "Stop cue" }).click();
  assert.equal(await page.locator("#speech-status").textContent(), "");
  await page.locator("#mark").click();
  assert.equal(await page.locator("#markers button").count(), 1);
  await page.evaluate(() => window.say("Hey Coach, replay rep one"));
  await page.waitForFunction(
    () => Number(document.querySelector("#frame-seek").value) > 0,
  );
  await quiet();
  await page.evaluate(() =>
    window.say("Hey Coach, log that set at 135 pounds"),
  );
  assert.match(
    await page.locator("#log-message").innerText(),
    /Power clean logged · 1 rep · 135 lb/,
  );
  await quiet();
  await page.evaluate(() =>
    window.say("Hey Coach, log that set at 60 kilograms"),
  );
  await page.locator("#nav-log").click();
  assert.equal(await page.locator("#workout-list li").count(), 2);
  assert.match(
    await page.locator("#workout-list").innerText(),
    /1 rep · 60 kg/,
  );
  await page.evaluate(() =>
    window.say("Hey Coach, log squat five reps at 135 pounds"),
  );
  assert.match(
    await page.locator("#workout-list").innerText(),
    /5 reps · 135 lb/,
  );
  await page.getByRole("button", { name: "Turn voice off" }).click();
});
