import assert from "node:assert/strict";
import test from "node:test";
import { coachSet } from "../src/coaching.js";
import { exercises } from "../src/exercises.js";
import { cueClip } from "../src/coach-speaker.js";

const squat = exercises.squat;
const clean = exercises["power-clean"];
function lower(start, descent, bottomAngle) {
  const rep = { start, bottom: start + descent, end: start + descent + 0.5 };
  const frames = [
    { time: rep.start, limb: { angle: 170 } },
    { time: rep.bottom, limb: { angle: bottomAngle } },
    { time: rep.end, limb: { angle: 170 } },
  ];
  return { rep, frames };
}
test("bodybuilding feedback identifies the measured rep, depth change or faster descent", () => {
  const first = lower(0, 1, 81);
  const last = lower(2, 0.5, 100);
  const feedback = (exercise) =>
    coachSet(
      exercise,
      [...first.frames, ...last.frames],
      [first.rep, last.rep],
    );
  assert.match(feedback(squat).observation, /rep 2.*19° less bend/);
  assert.equal(cueClip(feedback(squat).headline), "match-depth");
  assert.equal(
    cueClip(feedback(exercises["biceps-curl"]).headline),
    "curl-range",
  );
  assert.deepEqual(
    feedback(squat).evidence.map((m) => m.time),
    [1, 2.5],
  );
  last.frames[1].limb.angle = 84;
  assert.deepEqual(
    feedback(exercises["push-up"]).evidence.map((m) => m.time),
    [0, 1, 2, 2.5],
  );
  assert.match(
    feedback(exercises["push-up"]).observation,
    /1.0 s on rep 1 and 0.5 s on rep 2/,
  );
  assert.equal(feedback(squat).time, 2);
  assert.equal(cueClip(feedback(squat).headline), "match-pace");
});
test("clean advice points to a sustained change after a detected catch", () => {
  const rep = { start: 0, catchTime: 1, end: 1.3 };
  const frames = [152, 132, 129, 170].map((kneeAngle, i) => ({
    time: 1 + i / 16,
    limb: {},
    rack: true,
    kneeAngle,
  }));
  assert.match(coachSet(clean, frames, [rep]).observation, /20° more bend/);
  assert.equal(coachSet(clean, frames, [rep]).time, 1);
  assert.deepEqual(
    coachSet(clean, frames, [rep]).evidence.map((m) => m.time),
    [1, 1 + 1 / 16, rep.end],
  );
  frames[1].kneeAngle = 129;
  frames[2].kneeAngle = 132;
  assert.equal(coachSet(clean, frames, [rep]).evidence[1].time, frames[2].time);
  frames[2].kneeAngle = 150;
  assert.match(coachSet(clean, frames, [rep]).observation, /catch-to-stand/);
});
test("untracked movement and manual markers cannot produce technique findings", () => {
  const { rep, frames } = lower(0, 1, 90);
  const manual = coachSet(exercises.other, [], [{ start: 0, manual: true }]);
  assert.match(manual.observation, /manual markers/);
  assert.equal(manual.evidence, undefined);
  assert.equal(
    coachSet(squat, frames, [{ start: 0, manual: true }]).time,
    undefined,
  );
  frames[1].limb = null;
  assert.match(coachSet(squat, frames, [rep]).observation, /track your knee/);
  assert.equal(coachSet(clean, [{ limb: {}, low: true }], []).time, undefined);
});

test("an unconfirmed clean labels observed rack positions without declaring a catch", () => {
  const frames = [
    { time: 0.6, kneeAngle: 135, rack: true, aboveParallel: true },
    { time: 1.2, kneeAngle: 168, rack: true, aboveParallel: true },
  ];
  const feedback = coachSet(clean, frames, []);
  assert.equal(feedback.time, undefined);
  assert.match(feedback.observation, /couldn't verify a complete clean/);
  assert.deepEqual(feedback.evidence, [
    { phase: "Bent-knee rack position", time: 0.6 },
    { phase: "Upright rack position", time: 1.2 },
  ]);
});

test("receiving depth is assessed from position and recovery is interpreted relative to the set", () => {
  const rep = { start: 0, catchTime: 1, end: 1.5 };
  const frames = [158, 130, 128, 170].map((kneeAngle, i) => ({
    time: 1 + i / 16,
    kneeAngle,
    rack: true,
    aboveParallel: true,
  }));
  assert.match(
    coachSet(clean, frames, [rep]).evidence[1].detail,
    /Hip above knee/,
  );
  frames[1].aboveParallel = false;
  assert.doesNotMatch(
    coachSet(clean, frames, [rep]).evidence[1].detail,
    /Hip above knee/,
  );
  frames[1].kneeAngle = frames[2].kneeAngle = 155;
  const completed = coachSet(clean, frames, [rep]);
  assert.equal(completed.voiceClip, "stand-tall");
  assert.equal(completed.time, rep.end);
  assert.ok(completed.evidence.some(m => m.phase === "Standing finish" && m.time === completed.time));
  assert.match(
    coachSet(clean, frames, [rep]).assessment,
    /hands still at shoulder height/,
  );
  const later = { start: 2, catchTime: 3, end: 4.2 };
  const combined = [
    ...frames,
    ...frames.map((f) => ({ ...f, time: f.time + 2 })),
  ];
  assert.match(
    coachSet(clean, combined, [rep, later]).assessment,
    /Rep 2 took longer to stand than rep 1/,
  );
});

test("strength assessment distinguishes one reference rep, repeatable pace and reduced range", () => {
  const a = lower(0, 1, 85),
    b = lower(2, 1, 88);
  assert.match(coachSet(squat, a.frames, [a.rep]).headline, /reference/);
  const assess = () =>
    coachSet(squat, [...a.frames, ...b.frames], [a.rep, b.rep]).assessment;
  assert.match(assess(), /repeatable/);
  b.frames[1].limb.angle = 110;
  assert.match(assess(), /range shortened on rep 2/);
});

test("front-rack advice uses a sustained same-side view and distinguishes elbow from wrist height", () => {
  const rep = { start: 0, catchTime: 1, end: 1.625 };
  const frames = Array.from({ length: 11 }, (_, i) => ({
    time: 1 + i / 16,
    rack: true,
    kneeAngle: i === 10 ? 170 : 140,
    arm: {
      side: "right",
      angle: 60,
      tilt: 35,
      wristBelowShoulder: 0.03,
      elbowBelowShoulder: 0.35,
    },
  }));
  const assess = () => coachSet(clean, frames, [rep]);
  const rack = assess().evidence.find((m) => m.joint === "elbow");
  assert.equal(rack.time, 1 + 3 / 16);
  assert.match(assess().frontRack, /right elbow stayed low/);
  assert.match(assess().assessment, /35° below level/);
  frames.forEach((f) => {
    f.arm.elbowBelowShoulder = 0.1;
    f.arm.tilt = 7;
    f.arm.wristBelowShoulder = 0.25;
  });
  assert.match(assess().frontRack, /right wrist stayed below/);
  for (const f of frames) {
    f.arm.angle = 51;
    f.arm.wristBelowShoulder = -0.25;
    f.arm.elbowBelowShoulder = 0.04;
    f.arm.tilt = 3;
  }
  const highRack = assess().evidence.find((m) => m.joint === "elbow");
  assert.match(highRack.takeaway, /right elbow is up/);
  assert.match(highRack.cue, /rise with your shoulder/);
  // A later sustained low rack in the receiving window takes priority over
  // an initially level elbow. A single low frame cannot trigger the cue.
  frames[5].arm.elbowBelowShoulder = 0.4;
  frames[5].arm.tilt = 32;
  assert.equal(assess().voiceClip, "stand-tall");
  frames[6].arm.elbowBelowShoulder = frames[7].arm.elbowBelowShoulder = 0.4;
  frames[6].arm.tilt = frames[7].arm.tilt = 32;
  assert.equal(assess().voiceClip, "meet-the-bar");
  assert.match(assess().assessment, /right elbow stayed low/);
  assert.equal(assess().time, frames[6].time);
  frames.forEach((f, i) => {
    f.arm.side = i % 2 ? "left" : "right";
  });
  assert.match(assess().frontRack, /arm was unclear/);
  assert.ok(!assess().evidence.some((m) => m.joint === "elbow"));
});

test("a clean pull cue needs a sustained same-arm bend before turnover", () => {
  const rep = { start: 0, catchTime: 0.375, end: 0.625 };
  const frames = [175, 172, 146, 145, 100, 70, 51, 51, 51, 51, 51].map((angle, i) => ({
    time: i / 16, kneeAngle: i === 10 ? 172 : 145,
    rack: i >= 6, low: i < 2, pull: i >= 2 && i < 6,
    belowMidThigh: i < 4, wristY: 0.8 - 0.04 * i,
    arm: { side: "right", angle, tilt: 2, elbowBelowShoulder: 0.03, wristBelowShoulder: 0.04 },
  }));
  const assess = () => coachSet(clean, frames, [rep]);
  assert.equal(assess().voiceClip, "clean-early-arm");
  assert.match(assess().assessment, /172° to 145°/);
  assert.equal(assess().time, frames[3].time);
  frames[3].arm.side = "left";
  assert.equal(assess().voiceClip, "stand-tall");
  frames[3].arm.side = "right";
  frames[3].belowMidThigh = false;
  assert.equal(assess().voiceClip, "stand-tall");
  frames[3].belowMidThigh = true;
  frames[2].arm = null;
  assert.equal(assess().voiceClip, "stand-tall");
});

test("a visible rack release before standing earns a load cue, while a cut-off or hidden finish does not", () => {
  const low = { low: true },
    pull = { pull: true };
  const rack = { rack: true, kneeAngle: 127, wristBelowShoulder: 0.1 };
  const down = { low: true, kneeAngle: 99, wristBelowShoulder: 0.95 };
  const poses = [low, low, pull, rack, rack, rack, down, down, down];
  const review = (items, markers = []) =>
    coachSet(
      clean,
      items.map((item, i) => ({
        time: i / 16,
        limb: item ? {} : null,
        ...item,
      })),
      markers,
    );
  const missed = review(poses);
  assert.match(missed.assessment, /Likely missed clean/);
  assert.match(missed.headline, /lighter on the next one/);
  assert.equal(cueClip(missed.headline), "missed-clean");
  assert.deepEqual(
    missed.evidence.map((f) => f.time),
    [3 / 16, 6 / 16],
  );
  for (const partial of [
    poses.slice(0, 6),
    poses.slice(0, 7),
    poses.slice(3),
    [low, pull, rack, rack, null, down, down, down],
    [low, pull, rack, rack, { ...rack, kneeAngle: 171 }, down, down, down],
    [low, pull, pull, down, down, down],
  ])
    assert.doesNotMatch(review(partial).assessment, /missed/i);
  const success = { start: 0, catchTime: 3 / 16, end: 7 / 16 };
  assert.doesNotMatch(review(poses, [success]).assessment, /missed/i);
  assert.match(
    review(
      [
        ...poses.slice(0, 6),
        { ...rack, kneeAngle: 172 },
        { ...rack, kneeAngle: 174 },
        ...poses,
      ],
      [success],
    ).assessment,
    /Likely missed clean/,
  );
});
