import { jointAngle, visibleSide } from "./pose-geometry.js";

export function measurePowerClean(landmarks, width, height, exercise) {
  const { points, reason } = visibleSide(landmarks, exercise);
  if (!points) return { limb: null, reason };
  const [wrist, elbow, shoulder, hip, knee, ankle] = points;
  const distance = (a, b) =>
    Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  const scale = Math.max(distance(shoulder, hip), 0.7 * distance(knee, ankle));
  const kneeAngle = jointAngle(hip, knee, ankle, width, height);
  if (scale < 1 || kneeAngle === null)
    return { limb: null, reason: "Body landmarks overlap" };
  const below = (a, b) => ((a.y - b.y) * height) / scale;
  const wristAtKnee = below(wrist, knee);
  const wristAtShoulder = below(wrist, shoulder);
  const elbowAtWrist = below(elbow, wrist);
  const rack =
    distance(wrist, shoulder) / scale <= 0.65 &&
    Math.abs(wristAtShoulder) <= 0.42 &&
    elbowAtWrist >= -0.22 &&
    elbowAtWrist <= 0.55;
  return {
    limb: { points: points.map((p) => [p.x, p.y]) },
    wristY: wrist.y,
    low: wristAtKnee >= -0.15 && below(wrist, hip) >= 0.35,
    pull: wristAtKnee < -0.15 && wristAtShoulder > 0.42,
    rack,
    aboveParallel: below(knee, hip) > 0.04,
    kneeAngle,
  };
}

// Require evidence for each phase, including a dip in the rack and a brief
// standing finish. A new rep must return to the low position to rearm.
export function countPowerCleans(samples) {
  const reps = [];
  let phase = "idle",
    lowWrist,
    start,
    pullTime,
    catchTime,
    standingSince;
  let previous = -Infinity;
  for (const frame of samples) {
    const { time } = frame;
    if (!frame.limb) continue;
    if (time - previous > 0.25) phase = "idle";
    previous = time;
    if (frame.low) {
      if (phase !== "low" || frame.wristY >= lowWrist) {
        start = time;
        lowWrist = frame.wristY;
      }
      phase = "low";
      continue;
    }
    if (phase === "low" && frame.pull) {
      phase = "pull";
      pullTime = time;
    }
    if (phase === "pull") {
      if (time - pullTime > 2.5 || (frame.rack && !frame.aboveParallel))
        phase = "idle";
      else if (frame.rack && frame.kneeAngle <= 160) {
        phase = "caught";
        catchTime = time;
        standingSince = null;
      }
      continue;
    }
    if (phase !== "caught") continue;
    if (!frame.rack || !frame.aboveParallel) {
      phase = "idle";
    } else if (frame.kneeAngle >= 165 && time > catchTime) {
      standingSince ??= time;
      if (time - standingSince >= 0.1) {
        reps.push({ start, catchTime, end: time });
        phase = "idle";
      }
    } else standingSince = null;
  }
  return reps;
}
