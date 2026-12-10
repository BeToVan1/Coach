import { jointAngle, visibleSide } from "./pose-geometry.js";

// The pull only needs the wrist, shoulder, hip and an approximate knee height.
// Reserve the full six-landmark check for the catch and standing finish.
const pullView = {
  landmarks: [
    [15, 11, 23, 25],
    [16, 12, 24, 26],
  ],
  visibility: [0.65, 0.65, 0.65, 0.4],
  outside: "Wrist, shoulder, hip or knee outside frame",
};

export function measurePowerClean(landmarks, width, height, exercise) {
  const full = visibleSide(landmarks, exercise);
  const view = full.points ? full : visibleSide(landmarks, pullView);
  if (!view.points) return { limb: null, reason: view.reason };
  const points = view.points;
  const [wrist, shoulder, hip, knee] = full.points
    ? [points[0], points[2], points[3], points[4]]
    : points;
  const distance = (a, b) =>
    Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  const scale = Math.max(
    distance(shoulder, hip),
    full.points ? 0.7 * distance(knee, points[5]) : 0,
  );
  if (scale < 1) return { limb: null, reason: "Body landmarks overlap" };
  const below = (a, b) => ((a.y - b.y) * height) / scale;
  const wristAtKnee = below(wrist, knee);
  const wristAtShoulder = below(wrist, shoulder);
  const sample = {
    limb: { points: points.map((p) => [p.x, p.y]) },
    side: wrist === landmarks[15] ? "left" : "right",
    wristY: wrist.y,
    wristBelowShoulder: wristAtShoulder,
    low: wristAtKnee >= -0.15 && below(wrist, hip) >= 0.35,
    pull: wristAtKnee < -0.15 && wristAtShoulder > 0.42,
  };
  if (!full.points) return sample;
  const kneeAngle = jointAngle(hip, knee, points[5], width, height);
  if (kneeAngle === null) return sample;
  const elbow = points[1];
  // Short projected segments make the elbow angle unstable even with visible landmarks.
  const armAngle =
    Math.min(distance(wrist, elbow), distance(elbow, shoulder)) >= 0.12 * scale
      ? jointAngle(shoulder, elbow, wrist, width, height)
      : null;
  const arm =
    armAngle === null
      ? null
      : {
          angle: armAngle,
          side: sample.side,
          // Image-plane inclination, positive when the elbow is below the shoulder.
          tilt: Math.atan2((elbow.y - shoulder.y) * height,
            Math.abs(elbow.x - shoulder.x) * width) * 180 / Math.PI,
          elbowBelowShoulder: below(elbow, shoulder),
          wristBelowShoulder: wristAtShoulder,
        };
  const elbowAtWrist = below(elbow, wrist);
  const wristDistance = distance(wrist, shoulder) / scale;
  const elbowForward = elbowAtWrist >= -0.22 && elbowAtWrist <= 0.55;
  return {
    ...sample,
    arm,
    belowMidThigh: wrist.y >= (hip.y + knee.y) / 2,
    rack:
      wristDistance <= 0.65 &&
      Math.abs(wristAtShoulder) <= 0.42 &&
      elbowForward,
    nearRack:
      wristDistance <= 0.7 && Math.abs(wristAtShoulder) <= 0.6 && elbowForward,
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
    lastRack,
    standingSince;
  let previous = -Infinity;
  for (const frame of samples) {
    const { time } = frame;
    if (!frame.limb) {
      standingSince = null;
      continue;
    }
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
        catchTime = lastRack = time;
        standingSince = null;
      }
      continue;
    }
    if (phase !== "caught") continue;
    // A brief wobble in the projected wrist position can interrupt a held rack.
    // Only strict rack samples can confirm the standing finish.
    if (
      !frame.rack &&
      frame.nearRack &&
      frame.aboveParallel &&
      time - lastRack <= 0.25
    ) {
      standingSince = null;
      continue;
    }
    if (frame.rack) lastRack = time;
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

// A miss needs a visible end to the attempt. A clip ending mid-catch, or a
// tracking gap that could hide a successful stand, cannot establish one.
export function findMissedCleans(samples) {
  const misses = [];
  let attempt;
  let lastTime = -Infinity;
  for (const frame of samples) {
    const { time, kneeAngle } = frame;
    if (!frame.limb || time - lastTime > 0.14) attempt = undefined;
    lastTime = time;
    if (!frame.limb) continue;

    if (attempt?.catchTime !== undefined) {
      if (!Number.isFinite(kneeAngle) || kneeAngle >= 158) {
        attempt = undefined;
        continue;
      }
      if (frame.rack || frame.nearRack) {
        attempt.rackSamples++;
        attempt.lastRack = time;
        attempt.release = undefined;
      } else if (
        attempt.rackSamples >= 2 &&
        frame.wristBelowShoulder >= 0.7 &&
        kneeAngle <= 150
      ) {
        if (attempt.release === undefined) {
          // Observe the transition directly from the rack to the lowered hands.
          if (time - attempt.lastRack > 0.25) {
            attempt = undefined;
            continue;
          }
          attempt.release = time;
        }
        if (time - attempt.release >= 0.1) {
          misses.push({
            start: attempt.start,
            catchTime: attempt.catchTime,
            release: attempt.release,
            end: time,
          });
          attempt = undefined;
        }
      } else {
        attempt.release = undefined;
        if (time - attempt.lastRack > 0.25) attempt = undefined;
      }
      continue;
    }

    if (frame.low) attempt = { start: time };
    else if (attempt) {
      if (attempt.pullTime === undefined) {
        if (time - attempt.start > 0.3) attempt = undefined;
        else if (frame.pull) attempt.pullTime = time;
      } else if (time - attempt.pullTime > 2.5) attempt = undefined;
      else if (frame.rack && kneeAngle <= 155) {
        attempt.catchTime = attempt.lastRack = time;
        attempt.rackSamples = 1;
      }
    }
  }
  return misses;
}
