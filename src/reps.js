import { jointAngle, visibleSide } from "./pose-geometry.js";
import { exercises } from "./exercises.js";

const maxTrackingGap = 0.4;

export function measureJoint(landmarks, width, height, exercise) {
  const { points, reason } = visibleSide(landmarks, exercise);
  if (!points) return { limb: null, reason };
  const angle = jointAngle(...points, width, height);
  if (angle === null)
    return { limb: null, reason: exercise.limb + " landmarks overlap" };
  if (angle >= exercise.extended && exercise.extensionDirection) {
    const [, elbow, wrist] = points;
    const aboveElbow = exercise.extensionDirection === "up";
    if (aboveElbow ? wrist.y >= elbow.y : wrist.y <= elbow.y)
      return {
        limb: null,
        reason: "Wrist outside the expected starting position",
      };
  }
  const limb = { points: points.map((p) => [p.x, p.y]), angle };
  if (exercise.bentAtKneeHeight) {
    const [shoulder, hip, knee] = points;
    const wrist = landmarks[shoulder === landmarks[11] ? 15 : 16];
    const thigh = Math.hypot(
      (hip.x - knee.x) * width,
      (hip.y - knee.y) * height,
    );
    const wristAtKnee =
      wrist?.visibility >= 0.65 &&
      wrist.x >= 0 &&
      wrist.x <= 1 &&
      wrist.y >= 0 &&
      wrist.y <= 1 &&
      (knee.y - wrist.y) * height <= thigh * 0.12;
    return { limb, wristAtKnee };
  }
  if (exercise.flexionAtTop)
    return { limb, side: points[0] === landmarks[11] ? "left" : "right" };
  return { limb };
}

export function reachesBentPosition(sample, exercise) {
  return (
    sample.limb.angle <= exercise.bent ||
    (sample.wristAtKnee === true &&
      sample.limb.angle <= exercise.bentAtKneeHeight)
  );
}

export function loweringDuration(rep) {
  return rep.top === undefined ? rep.bottom - rep.start : rep.end - rep.top;
}

export function countReps(samples, exercise = exercises.squat) {
  const reps = [];
  let phase = "unknown",
    start = 0,
    bottom = 0,
    lowest = Infinity;
  let lastVisible = -Infinity;
  let previousSide;
  for (const sample of samples) {
    const { time, limb, side } = sample;
    if (!limb) continue;
    if (time - lastVisible > maxTrackingGap || side !== previousSide)
      phase = "unknown";
    previousSide = side;
    lastVisible = time;
    const angle = limb.angle;
    if (angle >= exercise.extended && !sample.wristAtKnee) {
      if (phase === "bent" && time - start >= 0.45)
        reps.push(
          exercise.flexionAtTop
            ? { start, top: bottom, end: time }
            : { start, bottom, end: time },
        );
      phase = "extended";
      start = time;
      lowest = Infinity;
    } else if (phase !== "unknown") {
      if (phase === "extended") phase = "descending";
      if (reachesBentPosition(sample, exercise)) phase = "bent";
      if (angle < lowest) {
        lowest = angle;
        bottom = time;
      }
    }
  }
  return reps;
}
