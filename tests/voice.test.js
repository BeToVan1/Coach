import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, setupVoice } from "../src/voice.js";
import { receiptAudio } from "../src/voice-log.js";
import lines from "../src/spoken-lines.json" with { type: "json" };

test("spoken logs consume the whole command and preserve quantities and units", () => {
  for (const weight of ["135 pounds", "one hundred and thirty-five lbs"]) {
    assert.deepEqual(parseCommand("log that set at " + weight), {
      action: "log-set",
      load: 135,
      unit: "lb",
    });
  }
  assert.deepEqual(
    parseCommand("log bench press for 5 reps at two point five kilos"),
    {
      action: "log-set",
      exercise: "bench-press",
      reps: 5,
      load: 2.5,
      unit: "kg",
    },
  );
  assert.deepEqual(
    parseCommand(
      "Log lunch, 1,200 calories and 35.5g of protein, 0 grams fat.",
    ),
    {
      action: "log-meal",
      name: "Lunch",
      values: { kcal: 1200, protein: 35.5, fat: 0 },
    },
  );
  for (const bad of [
    "log lunch",
    "log lunch 50",
    "log dinner 5 cups of protein",
    "log snack -2 calories",
    "log lunch 600 calories or 700 calories",
    "log dinner 10 grams fat and maybe six",
    "log lunch 5 grams fat and 6 grams fat",
    "log this set at 135",
    "log squat 2.5 reps",
    "log lunch thirty four five calories",
    "log lunch 600 calories [unk]",
  ])
    assert.equal(parseCommand(bad), null, bad);
  const clips = receiptAudio({
    kind: "meal",
    protein: 30.05,
    fat: 0,
    kcal: 1200,
  });
  assert.deepEqual(clips, [
    "meal-logged",
    "num-one",
    "num-thousand",
    "num-two",
    "num-hundred",
    "log-kcal",
    "num-thirty",
    "num-point",
    "num-zero",
    "num-five",
    "log-protein",
    "num-zero",
    "log-fat",
  ]);
  assert.ok(clips.every((id) => Object.hasOwn(lines, id)));
});

test("commands distinguish specific exercises and numbered reps from conversation", () => {
  assert.deepEqual(parseCommand("Start a push-up set."), {
    action: "start",
    exercise: "push-up",
  });
  assert.deepEqual(parseCommand("start set"), {
    action: "start",
    exercise: undefined,
  });
  assert.deepEqual(parseCommand("End the set!"), { action: "end" });
  for (const spoken of ["two", "2"]) {
    assert.deepEqual(parseCommand("replay rep " + spoken), {
      action: "replay",
      number: 2,
    });
  }
  for (const spoken of [
    "do not start set",
    "replay rep zero",
    "replay rep -1",
    "replay rep",
    "start a bench set",
  ]) {
    assert.equal(parseCommand(spoken), null);
  }
});

test("wake phrase admits one final command and resets on timeout, error or opt-out", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  let recognizer;
  class Recognition {
    constructor() {
      recognizer = this;
    }
    start() {
      this.onstart();
    }
    abort() {
      this.onend();
    }
    say(transcript, isFinal = true) {
      this.onresult({
        resultIndex: 0,
        results: [{ isFinal, 0: { transcript } }],
      });
    }
  }
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { SpeechRecognition: Recognition },
  });
  t.after(() => {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else delete globalThis.window;
  });
  const button = { setAttribute() {} };
  const feedback = {};
  const actions = [];
  setupVoice(button, feedback, (command) => actions.push(command.action));
  button.onclick();
  const wake = () => recognizer.say("Hey, Coach!");
  recognizer.say("She said hey coach end set");
  recognizer.say("Hey coaching end set");
  recognizer.say("Hey Coach, end set", false);
  recognizer.say("end set");
  assert.deepEqual(actions, []);

  wake();
  recognizer.onend(); // A browser can restart recognition between phrases.
  recognizer.say("end set");
  recognizer.say("end set");
  assert.deepEqual(actions, ["end"]);

  wake();
  t.mock.timers.tick(8001);
  assert.match(feedback.textContent, /Listening for “Hey Coach”/);
  recognizer.say("end set");
  wake();
  recognizer.say("some other conversation");
  recognizer.say("end set");
  wake();
  button.onclick();
  recognizer.say("Hey Coach, end set");
  button.onclick();
  recognizer.say("end set");
  wake();
  recognizer.onerror({ error: "not-allowed" });
  t.mock.timers.tick(9000);
  assert.match(feedback.textContent, /not-allowed/);
  assert.deepEqual(actions, ["end"]);
});
