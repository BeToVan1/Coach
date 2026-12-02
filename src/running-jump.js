// All vertical distances are fractions of image height. Horizontal distances
// use the same units so torso-scaled thresholds also work in portrait video.
function visible(point) {
  return (
    point &&
    point.visibility >= 0.45 &&
    point.x >= 0 &&
    point.x <= 1 &&
    point.y >= 0 &&
    point.y <= 1
  );
}

export function measureRunningJump(pose, width, height) {
  if (!pose?.length) return { reason: "No pose detected" };
  const aspect = width / height;
  const feet = [],
    arms = [],
    hips = [],
    sizes = [];
  for (let side = 0; side < 2; side++) {
    const hip = pose[23 + side],
      shoulder = pose[11 + side],
      wrist = pose[15 + side];
    const foot = [pose[27 + side], pose[29 + side], pose[31 + side]].filter(
      visible,
    );
    // Use the lowest visible shoe landmark. Toe-off can follow heel lift.
    if (!foot.length)
      return { reason: "Both feet needed to track ground contact" };
    const sole = foot.reduce((a, b) => (a.y > b.y ? a : b));
    feet.push([sole.x, sole.y]);
    if (visible(hip) && visible(shoulder)) {
      hips.push(hip);
      sizes.push(Math.hypot((hip.x - shoulder.x) * aspect, hip.y - shoulder.y));
    }
    arms.push(
      visible(wrist) && visible(shoulder)
        ? {
            wrist: [wrist.x, wrist.y],
            shoulder: [shoulder.x, shoulder.y],
            forward: (wrist.x - shoulder.x) * aspect,
            up: shoulder.y - wrist.y,
          }
        : null,
    );
  }
  if (!hips.length || Math.max(...sizes) < 0.035)
    return { reason: "Move closer with hips and feet in view" };
  const hipX = hips.reduce((sum, p) => sum + p.x, 0) / hips.length;
  const hipY = hips.reduce((sum, p) => sum + p.y, 0) / hips.length;
  return {
    feet,
    arms,
    aspect,
    hipX: hipX * aspect,
    hipY,
    scale: Math.max(...sizes),
    soleY: Math.max(feet[0][1], feet[1][1]),
    limb: { points: [feet[0], [hipX, hipY], feet[1]] },
  };
}

// Each shoe has its own floor position in an oblique side view. Work back
// from the final support positions and find each moving foot settling there.
function lastContacts(approach, scale) {
  const contacts = [];
  for (let side = 0; side < 2; side++) {
    const end = approach.at(-1);
    const planted = approach.filter((f) => end.time - f.time <= 0.12);
    if (planted.every((f) => f.soleY - f.feet[side][1] > 0.35 * scale))
      continue;
    const x = planted.map((f) => f.feet[side][0]).sort((a, b) => a - b)[
      Math.floor(planted.length / 2)
    ];
    const y = Math.max(...planted.map((f) => f.feet[side][1]));
    const atPlant = (f) =>
      Math.abs(f.feet[side][0] - x) * f.aspect <= 0.3 * scale &&
      Math.abs(f.feet[side][1] - y) <= 0.17 * scale;
    if (planted.length < 2 || !planted.every(atPlant)) continue;
    let first = approach.length - 1;
    for (let i = first - 1; i >= 0; i--) {
      if (atPlant(approach[i])) first = i;
      else if (!i || !atPlant(approach[i - 1])) break;
    }
    if (first < 2 || end.time - approach[first].time < 0.06) continue;
    contacts.push({ frame: approach[first], side });
  }
  contacts.sort((a, b) => a.frame.time - b.frame.time);
  const [penultimate, plant] = contacts.slice(-2);
  if (!plant || plant.side === penultimate.side) return {};
  const interval = plant.frame.time - penultimate.frame.time;
  if (
    interval < 0.07 ||
    interval > 0.55 ||
    approach.at(-1).time - plant.frame.time > 0.45
  )
    return {};
  return { penultimate, plant };
}

function armSwing(approach, launch, direction, scale) {
  // Compare the same wrist across both windows. Prefer the side with the
  // clearest backswing when both arms stay visible.
  const swings = [];
  for (let side = 0; side < 2; side++) {
    const back = approach.filter((f) => f.arms[side]);
    const drive = launch.filter((f) => f.arms[side]);
    if (
      back.length < Math.max(2, 0.65 * approach.length) ||
      drive.length < Math.max(2, 0.65 * launch.length)
    )
      continue;
    const wristBack = (f) => -direction * f.arms[side].forward;
    const backswing = back.reduce((a, b) =>
      wristBack(a) >= wristBack(b) ? a : b,
    );
    const atLaunch = drive.reduce((a, b) =>
      a.arms[side].up >= b.arms[side].up ? a : b,
    );
    if (atLaunch.time <= backswing.time) continue;
    swings.push({
      side,
      backswing,
      atLaunch,
      reach: wristBack(backswing) / scale,
      rise: (atLaunch.arms[side].up - backswing.arms[side].up) / scale,
    });
  }
  return swings.sort((a, b) => b.reach - a.reach)[0];
}

function findFlights(segment) {
  const jumps = [];
  for (let i = 3; i < segment.length - 3; i++) {
    let apex = segment[i];
    if (apex.hipY > segment[i - 1].hipY || apex.hipY >= segment[i + 1].hipY)
      continue;
    let lo = i,
      hi = i;
    while (lo > 0 && apex.time - segment[lo - 1].time <= 1.25) lo--;
    while (hi + 1 < segment.length && segment[hi + 1].time - apex.time <= 0.75)
      hi++;
    const lead = segment.slice(lo, i),
      tail = segment.slice(i + 1, hi + 1);
    if (!lead.length || !tail.length) continue;
    const scale = apex.scale;
    const floor = Math.min(
      Math.max(...lead.map((f) => f.soleY)),
      Math.max(...tail.map((f) => f.soleY)),
    );
    const grounded = (f) => floor - f.soleY <= 0.14 * scale;
    const takeoff = lead.findLast(grounded),
      landing = tail.find(grounded);
    if (!takeoff || !landing || takeoff.time <= (jumps.at(-1)?.end ?? -1))
      continue;
    const airborne = segment
      .slice(lo, hi + 1)
      .filter((f) => f.time > takeoff.time && f.time < landing.time);
    apex = airborne.reduce((a, b) => (a.hipY < b.hipY ? a : b), apex);
    const flight = landing.time - takeoff.time;
    if (
      flight < 0.2 ||
      flight > 1.0 ||
      floor - apex.soleY < 0.34 * scale ||
      Math.min(takeoff.hipY, landing.hipY) - apex.hipY < 0.22 * scale
    )
      continue;
    const approach = lead.filter(
      (f) => f.time <= takeoff.time && takeoff.time - f.time <= 0.85,
    );
    const travel = takeoff.hipX - approach[0].hipX;
    if (approach.length < 5 || Math.abs(travel) < 0.52 * scale) continue;
    const { penultimate, plant } = lastContacts(approach, scale);
    const load = approach.filter(
      (f) => f.time >= (penultimate?.frame.time ?? takeoff.time - 0.45) - 0.08,
    );
    const launch = segment
      .slice(lo, hi + 1)
      .filter(
        (f) =>
          f.time >= takeoff.time - 0.05 &&
          f.time <= Math.min(apex.time, takeoff.time + 0.15),
      );
    const swing = armSwing(load, launch, Math.sign(travel), scale);
    jumps.push({
      start: Math.min(
        penultimate?.frame.time ?? takeoff.time,
        swing?.backswing.time ?? takeoff.time,
      ),
      penultimate,
      plant,
      swing,
      takeoff: takeoff.time,
      apex: apex.time,
      end: landing.time,
    });
    while (i + 1 < segment.length && segment[i + 1].time <= landing.time) i++;
  }
  return jumps;
}

export function countRunningJumps(frames) {
  const jumps = [];
  let segment = [];
  for (const frame of frames) {
    if (
      !frame.feet ||
      (segment.length && frame.time - segment.at(-1).time > 0.13)
    ) {
      jumps.push(...findFlights(segment));
      segment = [];
    }
    if (frame.feet) segment.push(frame);
  }
  return jumps.concat(findFlights(segment));
}

export function jumpPhases(rep) {
  const moments = [];
  for (const [contact, phase] of [
    [rep.penultimate, "Penultimate step"],
    [rep.plant, "Final plant"],
  ]) {
    if (contact)
      moments.push({
        rep,
        phase,
        time: contact.frame.time,
        guide: [contact.frame.feet[contact.side]],
        detail:
          phase === "Penultimate step"
            ? "The ring marks your second-to-last step. Let your arms sweep back as you step onto this foot."
            : "Your opposite foot closes the approach here. Move smoothly from this plant into the upward push.",
      });
  }
  if (rep.swing) {
    for (const [frame, phase] of [
      [rep.swing.backswing, "Arm backswing"],
      [rep.swing.atLaunch, "Arm drive"],
    ]) {
      const arm = frame.arms[rep.swing.side];
      moments.push({
        rep,
        phase,
        time: frame.time,
        guide: [arm.shoulder, arm.wrist],
        detail: "The line joins the shoulder to the tracked wrist.",
      });
    }
  }
  for (const [phase, time] of [
    ["Takeoff", rep.takeoff],
    ["Apex", rep.apex],
    ["Landing", rep.end],
  ]) {
    moments.push({
      rep,
      phase,
      time,
      detail: "Estimated from foot and hip motion in this view.",
    });
  }
  return moments.sort((a, b) => a.time - b.time);
}

export function coachRunningJump(exercise, frames, markers) {
  const jumps = markers.filter((rep) => Number.isFinite(rep.takeoff));
  if (!jumps.length)
    return {
      assessment: "A complete approach, flight and landing were unclear.",
      headline: "Keep the last three steps and landing in one side view.",
      observation: frames.some((f) => f.feet)
        ? "Coach needs a moving approach, both feet off the floor, and a visible landing."
        : "Coach could not follow both feet.",
      cue: exercise.setup,
    };
  const needsDrive = (rep) =>
    rep.swing && (rep.swing.reach < 0.18 || rep.swing.rise < 0.42);
  const rep =
    jumps.find(needsDrive) ??
    jumps.find((r) => r.penultimate && r.swing) ??
    jumps[0];
  const steps = rep.penultimate
    ? `The final foot planted ${(rep.plant.frame.time - rep.penultimate.frame.time).toFixed(2)} s after the penultimate step.`
    : "The last two foot contacts were unclear.";
  const swing = !rep.swing
    ? "The wrist was unclear around takeoff."
    : rep.swing.reach < 0.18
      ? "The tracked wrist stayed close to or ahead of the shoulder during the plant."
      : rep.swing.rise < 0.42
        ? "The tracked wrist went back but showed little upward drive at takeoff."
        : "The tracked wrist swung back and rose through takeoff.";
  const cue = !rep.swing
    ? "Keep your near wrist in view through takeoff."
    : rep.swing.reach < 0.18
      ? "Sweep your arms back as you enter the last two steps."
      : rep.swing.rise < 0.42
        ? "Drive your hands up as you push off the floor."
        : !rep.penultimate
          ? "Keep both shoes visible through the last two steps."
          : "Repeat that backswing into the plant and drive your arms up as you leave the floor.";
  return {
    assessment: swing,
    headline: cue,
    observation: steps,
    cue,
    time: rep.start,
    moment: "Replay the approach",
    evidence: jumpPhases(rep).filter((m) => m.guide),
    metric: rep.penultimate
      ? {
          label: "Penultimate to final plant",
          value: `${(rep.plant.frame.time - rep.penultimate.frame.time).toFixed(2)} s`,
        }
      : undefined,
  };
}
