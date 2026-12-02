import assert from "node:assert/strict";
import test from "node:test";
import { exercises } from "../src/exercises.js";
import { countReps, loweringDuration, measureJoint } from "../src/reps.js";
import { coachSet } from "../src/coaching.js";
import { parseCommand, exercisePhrases } from "../src/voice.js";

function pose(
  exercise,
  angle,
  side = 0,
  direction = exercise.extensionDirection,
) {
  const sign = direction === "up" ? 1 : -1;
  const radians = (angle * Math.PI) / 180;
  const coords = [
    [0.5, 0.5 + sign * 0.2],
    [0.5, 0.5],
    [0.5 + 0.2 * Math.sin(radians), 0.5 + sign * 0.2 * Math.cos(radians)],
  ];
  const points = [];
  exercise.landmarks[side].forEach((id, i) => {
    const [x, y] = coords[i];
    points[id] = { x, y, visibility: 0.9 };
  });
  return measureJoint(points, 640, 640, exercise);
}

for (const id of ["romanian-deadlift", "bench-press", "biceps-curl"]) {
  test(
    id + " counts two complete cycles, rejects partials, and times lowering",
    () => {
      const ex = exercises[id];
      // Each bend takes half a second, then the return takes one second.
      const angles = [
        170,
        135,
        ex.bent - 10,
        120,
        125,
        145,
        170,
        130,
        ex.bent - 10,
        120,
        125,
        145,
        170,
        130,
        ex.bent + 7,
        170,
      ];
      const samples = angles.map((angle, i) => ({
        time: i / 4,
        ...pose(ex, angle),
      }));
      const reps = countReps(samples, ex);
      assert.equal(reps.length, 2);
      assert.equal(loweringDuration(reps[0]), ex.flexionAtTop ? 1 : 0.5);
      assert.equal(reps[1].top ?? reps[1].bottom, 2);
      assert.equal(countReps(samples.slice(1, 6), ex).length, 0);
      const feedback = coachSet(ex, samples, reps);
      assert.ok(feedback.evidence.every((m) => Number.isFinite(m.time)));
      assert.equal(
        feedback.evidence[0].time,
        ex.flexionAtTop ? reps[0].top : reps[0].start,
      );
      assert.equal(feedback.cue, ex.trainingCue);
      const phrase = ex.name.toLowerCase();
      assert.ok(exercisePhrases.includes(phrase));
      assert.deepEqual(parseCommand("start a " + phrase + " set"), {
        action: "start",
        exercise: id,
      });
    },
  );
}

test("a curl and press require the selected starting orientation and curls stay on one arm", () => {
  const curl = exercises["biceps-curl"];
  assert.equal(pose(curl, 170, 0, "up").limb, null);
  assert.equal(pose(exercises["bench-press"], 170, 0, "down").limb, null);
  const samples = [170, 120, 55, 120, 170].map((angle, i) => ({
    time: i / 4,
    ...pose(curl, angle, i < 2 ? 0 : 1),
  }));
  assert.equal(countReps(samples, curl).length, 0);
});

test("an oblique hinge needs a visible knee-level wrist and cannot finish with hands still low", () => {
  const ex = exercises["romanian-deadlift"];
  const trace = [170, 154, 140, 160, 142, 168].map((angle, i) => ({
    time: i / 4,
    limb: { angle },
    wristAtKnee: i >= 2 && i <= 4,
  }));
  assert.equal(countReps(trace, ex).length, 1);
  assert.equal(countReps(trace, ex)[0].end, 1.25);
  assert.equal(
    countReps(
      trace.map((f) => ({ ...f, wristAtKnee: false })),
      ex,
    ).length,
    0,
  );
});
