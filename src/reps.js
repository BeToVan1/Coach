import { jointAngle, visibleSide } from "./pose-geometry.js";
import { exercises } from "./exercises.js";

const maxTrackingGap = 0.4;

export function measureJoint(landmarks, width, height, exercise) {
  const { points, reason } = visibleSide(landmarks, exercise);
  if (!points) return { limb: null, reason };
  const angle = jointAngle(...points, width, height);
  if (angle === null)
    return { limb: null, reason: exercise.limb + " landmarks overlap" };
  return { limb: { points: points.map((p) => [p.x, p.y]), angle } };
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
