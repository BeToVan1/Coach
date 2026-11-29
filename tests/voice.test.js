import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, setupVoice } from "../src/voice.js";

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
