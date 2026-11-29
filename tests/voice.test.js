import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand } from "../src/voice.js";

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
