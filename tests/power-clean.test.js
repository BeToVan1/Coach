import test from "node:test";
import assert from "node:assert/strict";
import { exercises } from "../src/exercises.js";

const clean = exercises["power-clean"];
const low = { low: true, wristY: 0.85 };
const rising = { pull: true };
const catchPose = { rack: true, aboveParallel: true, kneeAngle: 145 };
const stand = { ...catchPose, kneeAngle: 175 };
const finish = [stand, stand, stand];
const cycle = [low, rising, catchPose, ...finish];
const count = (poses) =>
  clean.count(
    poses.map((pose, i) => ({ time: i / 16, limb: pose ? {} : null, ...pose })),
  );

test("clean markers preserve the low start, catch and standing finish across two reps", () => {
  const reps = count([...cycle, stand, stand, ...cycle, stand]);
  assert.deepEqual(reps, [
    { start: 0, catchTime: 2 / 16, end: 5 / 16 },
    { start: 8 / 16, catchTime: 10 / 16, end: 13 / 16 },
  ]);
});
test("high pulls, low catches, rack-only clips and unconfirmed finishes earn no rep", () => {
  for (const poses of [
    [low, rising, rising, low],
    [low, rising, ...finish],
    [low, rising, catchPose, { ...catchPose, aboveParallel: false }, ...finish],
    [catchPose, ...finish],
    [low, rising, catchPose, stand],
    [low, rising, catchPose, {}, ...finish],
    [
      low,
      rising,
      catchPose,
      ...Array(6).fill({ ...catchPose, kneeAngle: 160 }),
    ],
    [low, rising, ...Array(48).fill(rising), catchPose, ...finish],
  ])
    assert.equal(count(poses).length, 0);
});
test("brief tracking gaps can bridge observed phases, long gaps reset the lift", () => {
  assert.equal(count([low, rising, null, catchPose, ...finish]).length, 1);
  assert.equal(
    count([low, rising, null, null, null, null, catchPose, ...finish]).length,
    0,
  );
  assert.equal(count([low, rising, null, ...finish]).length, 0);
});
test("same-side landmarks locate the rack and reject low-confidence or clipped wrists", () => {
  const landmarks = [];
  const coords = [
    [0.51, 0.24],
    [0.62, 0.25],
    [0.5, 0.23],
    [0.5, 0.55],
    [0.6, 0.7],
    [0.5, 0.86],
  ];
  clean.landmarks[1].forEach((id, i) => {
    const [x, y] = coords[i];
    landmarks[id] = { x, y, visibility: 0.9 };
  });
  const measure = () => clean.measure(landmarks, 640, 480, clean);
  assert.equal(measure().rack, true);
  assert.equal(measure().aboveParallel, true);
  assert.equal(measure().arm.side, "right");
  const expectedTilt = Math.atan2(0.02 * 480, 0.12 * 640) * 180 / Math.PI;
  assert.ok(Math.abs(measure().arm.tilt - expectedTilt) < 0.01);
  assert.ok(Number.isFinite(measure().arm.angle));
  assert.ok(Math.abs(measure().arm.wristBelowShoulder) < 0.15);
  landmarks[16].visibility = 0.3;
  assert.equal(measure().reason, "Low landmark visibility");
  assert.equal(measure().arm, undefined);
  landmarks[16].x = -0.1;
  assert.equal(measure().limb, null);
});

test("an obscured ankle can preserve a pull but cannot verify a catch or finish", () => {
  const landmarks = [];
  const coords = [
    [0.55, 0.72],
    [0.54, 0.58],
    [0.55, 0.38],
    [0.5, 0.6],
    [0.55, 0.72],
    [0.5, 0.9],
  ];
  const visibility = [0.8, 0.3, 0.99, 0.99, 0.5, 0.2];
  clean.landmarks[1].forEach((id, i) => {
    const [x, y] = coords[i];
    landmarks[id] = { x, y, visibility: visibility[i] };
  });
  const measure = () => clean.measure(landmarks, 360, 640, clean);
  const setup = measure();
  assert.ok(setup.low);
  landmarks[16].y = 0.54;
  const pull = measure();
  assert.ok(pull.pull);
  assert.equal(count([setup, pull, catchPose, ...finish]).length, 1);
  landmarks[16].y = 0.38;
  const partialRack = measure();
  assert.equal(count([setup, pull, partialRack, ...finish]).length, 0);
  assert.equal(
    count([setup, pull, catchPose, partialRack, partialRack, partialRack])
      .length,
    0,
  );
});
test("brief rack jitter preserves the catch, but earns no standing time", () => {
  const near = { ...stand, rack: false, nearRack: true };
  assert.equal(count([low, rising, catchPose, near, ...finish]).length, 1);
  assert.equal(
    count([low, rising, catchPose, ...Array(7).fill(near), ...finish]).length,
    0,
  );
  assert.equal(count([low, rising, catchPose, stand, near, stand]).length, 0);
  assert.equal(count([low, rising, catchPose, stand, null, stand]).length, 0);
});
