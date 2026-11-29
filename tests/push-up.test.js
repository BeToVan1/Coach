import assert from "node:assert/strict";
import test from "node:test";
import { exercises } from "../src/exercises.js";
import { countReps, measureJoint } from "../src/reps.js";

test("push-ups use shoulder, elbow and wrist and require a full return to the top", () => {
  const exercise = exercises["push-up"];
  const samples = [
    158, 130, 98, 130, 158, 120, 90, 125, 158, 120, 105, 158,
  ].map((angle, index) => {
    const pose = [];
    const radians = (angle * Math.PI) / 180;
    pose[12] = { x: 0.7, y: 0.5, visibility: 1 };
    pose[14] = { x: 0.5, y: 0.5, visibility: 1 };
    pose[16] = {
      x: 0.5 + 0.2 * Math.cos(radians),
      y: 0.5 + 0.2 * Math.sin(radians),
      visibility: 1,
    };
    return { time: index / 4, ...measureJoint(pose, 640, 640, exercise) };
  });
  assert.deepEqual(countReps(samples, exercise), [
    { start: 0, bottom: 0.5, end: 1 },
    { start: 1, bottom: 1.5, end: 2 },
  ]);
  assert.equal(measureJoint([], 640, 480, exercise).limb, null);
});
