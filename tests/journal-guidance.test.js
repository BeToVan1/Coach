import assert from "node:assert/strict";
import test from "node:test";
import { findFoods, portionEstimate } from "../src/food-estimate.js";
import { trainingPlan } from "../src/training-plan.js";

test("a confirmed food scales by edible grams, including fractional servings", () => {
  const banana = findFoods("bananas").find((row) => row[0] === "Banana, raw");
  const half = portionEstimate(banana, 50);
  assert.equal(half.kcal, Math.round(banana[2] / 2));
  assert.equal(half.carbs, Math.round(banana[4] * 5) / 10);
  assert.deepEqual(half.estimate, { fdcId: banana[1], grams: 50 });
  for (const invalid of [NaN, -1, 0, 10001])
    assert.equal(portionEstimate(banana, invalid), null);
  assert.deepEqual(findFoods("unlisted-example"), []);
});

test("training compares separate days at equivalent loads and excludes future or unrelated sets", () => {
  const latest = {
    kind: "set",
    name: "Squat",
    reps: 5,
    load: 100,
    unit: "lb",
    day: "2026-12-02",
    created: 5,
  };
  const history = [
    latest,
    { ...latest, reps: 3, created: 1 },
    { ...latest, day: "2026-12-01", reps: 4, load: 45.36, unit: "kg" },
    { ...latest, day: "2026-12-01", reps: 7, load: 120, created: 7 },
    { ...latest, day: "2026-12-03", reps: 8 },
    { ...latest, name: "Bench press", reps: 10 },
  ];
  const plan = trainingPlan(history, latest.day, "squat");
  assert.match(plan.evidence, /Previous: 4 reps/);
  assert.match(plan.advice, /one more clean rep at 100 lb/);
  assert.match(trainingPlan(history, "2026-11-30").advice, /Log a set/);
  assert.match(trainingPlan([latest], latest.day).advice, /baseline/);
  const clean = {
    ...latest,
    name: "Power clean",
    cue: "Keep the catch steady.",
  };
  assert.match(
    trainingPlan([clean], latest.day).advice,
    /Keep the catch steady/,
  );
  assert.match(
    trainingPlan([{ ...clean, reps: 0 }], latest.day).advice,
    /correct the count/,
  );
});
