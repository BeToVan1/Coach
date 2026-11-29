import { exercises } from "./exercises.js";

const maxTrackingGap = 0.4;

export function measureJoint(landmarks, width, height, exercise) {
  if (!landmarks?.length) return { limb: null, reason: "No pose detected" };
  const sides = exercise.landmarks.map((ids) => ids.map((i) => landmarks[i]));
  const inFrame = sides.filter((side) =>
    side.every((p) => p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1),
  );
  if (!inFrame.length) return { limb: null, reason: exercise.outside };
  const score = (limb) => Math.min(...limb.map((p) => p.visibility ?? 0));
  const limb = inFrame.sort((a, b) => score(b) - score(a))[0];
  if (score(limb) < 0.65)
    return { limb: null, reason: "Low landmark visibility" };
  const [first, joint, last] = limb;
  const vector = (p) => [(p.x - joint.x) * width, (p.y - joint.y) * height];
  const [a, b] = [vector(first), vector(last)];
  const length = Math.hypot(...a) * Math.hypot(...b);
  if (length < 1)
    return { limb: null, reason: exercise.limb + " landmarks overlap" };
  const cosine = (a[0] * b[0] + a[1] * b[1]) / length;
  return {
    limb: {
      points: limb.map((p) => [p.x, p.y]),
      angle: (Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI,
    },
  };
}

export function countReps(samples, exercise = exercises.squat) {
  const reps = [];
  let phase = "unknown",
    start = 0,
    bottom = 0,
    lowest = Infinity;
  let lastVisible = -Infinity;
  for (const { time, limb } of samples) {
    if (!limb) continue;
    if (time - lastVisible > maxTrackingGap) phase = "unknown";
    lastVisible = time;
    const angle = limb.angle;
    if (angle >= exercise.extended) {
      if (phase === "bottom" && time - start >= 0.45)
        reps.push({ start, bottom, end: time });
      phase = "extended";
      start = time;
      lowest = Infinity;
    } else if (phase !== "unknown") {
      if (phase === "extended") phase = "descending";
      if (angle <= exercise.bent) phase = "bottom";
      if (angle < lowest) {
        lowest = angle;
        bottom = time;
      }
    }
  }
  return reps;
}
