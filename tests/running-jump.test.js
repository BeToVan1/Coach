import assert from "node:assert/strict";
import test from "node:test";
import { exercises } from "../src/exercises.js";
import { coachSet } from "../src/coaching.js";
import { cueClip } from "../src/coach-speaker.js";
import { exercisePhrases, parseCommand } from "../src/voice.js";

const jump = exercises["running-jump"];

// The left shoe plants at sample 10, the right at 15. The athlete takes off
// after sample 19 and lands at 32. Reflect the entire pose to test direction.
function recording({
  direction = 1,
  arms = true,
  swing = true,
  travel = true,
} = {}) {
  return Array.from({ length: 40 }, (_, i) => {
    const arc = i > 19 && i < 32 ? Math.sin((Math.PI * (i - 19)) / 13) : 0;
    const hipX = travel ? 0.21 + Math.min(i, 19) * 0.017 : 0.5;
    const hipY = 0.6 - 0.2 * arc;
    const pose = [];
    function point(id, x, y) {
      pose[id] = { x: direction === 1 ? x : 1 - x, y, visibility: 1 };
    }
    for (let side = 0; side < 2; side++) {
      const plant = side ? 15 : 10;
      point(23 + side, hipX, hipY);
      point(11 + side, hipX, hipY - 0.2);
      const planted = i >= plant;
      point(
        31 + side,
        0.25 + plant * 0.017 + (planted ? 0 : 0.017 * (i - plant)),
        (planted ? 0.9 : 0.83) - 0.2 * arc,
      );
      if (arms)
        point(
          15 + side,
          hipX + (swing ? (i < 19 ? -0.12 : 0.13) : 0),
          hipY + (swing && i >= 19 ? -0.28 : 0.04),
        );
    }
    return { time: i / 24, ...jump.measure(pose, 640, 480) };
  });
}

test("approach jumps in either direction link the last two contacts and same-arm swing to replay", () => {
  for (const direction of [1, -1]) {
    const frames = recording({ direction });
    const reps = jump.count(frames);
    assert.equal(reps.length, 1);
    const [rep] = reps;
    assert.equal(rep.penultimate.frame.time, 10 / 24);
    assert.equal(rep.plant.frame.time, 15 / 24);
    assert.ok(rep.takeoff < rep.apex && rep.apex < rep.end);
    assert.deepEqual(
      jump.replayPhases(rep).map((m) => m.time),
      jump
        .replayPhases(rep)
        .map((m) => m.time)
        .sort((a, b) => a - b),
    );
    const feedback = coachSet(jump, frames, reps);
    assert.match(feedback.assessment, /swung back and rose/);
    assert.equal(cueClip(feedback.headline), "jump-timing");
    assert.equal(feedback.metric.value, "0.21 s");
    assert.equal(feedback.evidence.length, 4);
    assert.ok(feedback.evidence.every((m) => m.rep === rep && m.guide.length));
    const repeat = frames.map((f) => ({ ...f, time: f.time + 2 }));
    assert.equal(jump.count([...frames, ...repeat]).length, 2);
  }
});

test("standing jumps, running without flight, cropped landings and gaps do not complete an approach jump", () => {
  const frames = recording();
  for (const clip of [
    recording({ travel: false }),
    frames.map((f) => ({ ...f, soleY: 0.9 })),
    frames.slice(0, 27),
    frames.filter((_, i) => i < 20 || i > 30),
  ])
    assert.equal(jump.count(clip).length, 0);
  assert.match(
    coachSet(jump, [], [{ start: 0, manual: true }]).assessment,
    /unclear/,
  );
});

test("foot and wrist evidence are independent and cue only visible movement", () => {
  const hidden = recording({ arms: false });
  const feedback = coachSet(jump, hidden, jump.count(hidden));
  assert.match(feedback.assessment, /wrist was unclear/);
  assert.deepEqual(
    feedback.evidence.map((m) => m.phase),
    ["Penultimate step", "Final plant"],
  );
  const limited = recording({ swing: false });
  assert.match(
    coachSet(jump, limited, jump.count(limited)).headline,
    /Sweep your arms back/,
  );
  const feetTogether = recording().map((f) => ({
    ...f,
    feet: [f.feet[0], f.feet[0]],
  }));
  const [rep] = jump.count(feetTogether);
  assert.equal(rep.penultimate, undefined);
  assert.ok(rep.swing);
  assert.match(
    coachSet(jump, feetTogether, [rep]).observation,
    /contacts were unclear/,
  );
  assert.equal(jump.measure([], 640, 480).reason, "No pose detected");
  assert.match(jump.measure([{}], 640, 480).reason, /Both feet/);
});

test("running jump and approach jump are available to both voice engines", () => {
  for (const name of ["running jump", "approach jump"]) {
    assert.ok(exercisePhrases.includes(name));
    assert.deepEqual(parseCommand("start a " + name + " set"), {
      action: "start",
      exercise: "running-jump",
    });
  }
});
