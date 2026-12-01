function moment(item, phase, time, detail) {
  return { rep: item.rep, phase, time, detail };
}

function cleanFeedback(reps) {
  // A single noisy knee estimate can look like an extra dip. Look for two
  // neighboring rack measurements showing the change before cueing it.
  for (const item of reps) {
    const { rep, number, frames } = item;
    const catchAngle = frames.find((f) => f.time === rep.catchTime)?.kneeAngle;
    let previous;
    for (const frame of frames) {
      if (frame.time < rep.catchTime) continue;
      const deeper =
        (frame.rack || frame.nearRack) && catchAngle - frame.kneeAngle >= 18;
      if (deeper && previous && frame.time - previous.time <= 0.13) {
        const extraBend = Math.round(
          catchAngle - Math.max(previous.kneeAngle, frame.kneeAngle),
        );
        return {
          headline: "Drive up from the catch.",
          evidence: [
            moment(item, "Catch", rep.catchTime),
            moment(
              item,
              "After the catch",
              previous.kneeAngle >= frame.kneeAngle
                ? previous.time
                : frame.time,
            ),
          ],
          metric: {
            label: "Extra knee bend after catch",
            value: `${extraBend}°`,
          },
          observation: `On rep ${number}, your knees continued to bend after the catch. The camera measured about ${extraBend}° more bend before you stood up.`,
          cue: `On your next clean, let your legs absorb the catch and keep your elbows up as you stand. Compare the two marked frames on rep ${number} to see where the extra bend occurred. Some bend as you receive the bar is expected.`,
          time: rep.catchTime,
          moment: "Watch the catch",
        };
      }
      previous = deeper ? frame : undefined;
    }
  }
  const first = reps[0];
  const recovery = (item) => item.rep.end - item.rep.catchTime;
  const slower = reps
    .slice(1)
    .find(
      (item) =>
        recovery(item) >= recovery(first) + 0.5 &&
        recovery(item) >= 1.5 * recovery(first),
    );
  if (slower)
    return {
      headline: "Recover with the rack.",
      evidence: [first, slower].flatMap(recoveryFrames),
      metric: {
        label: "Catch to stand",
        value: `${recovery(slower).toFixed(1)} s`,
      },
      observation: `From the catch to standing, rep ${slower.number} took about ${recovery(slower).toFixed(1)} s versus ${recovery(first).toFixed(1)} s on rep ${first.number}.`,
      cue: `Compare the catch and standing frames on reps ${first.number} and ${slower.number}. On your next set, keep your elbows up as you stand and look for the smooth recovery you had on rep ${first.number}.`,
      time: slower.rep.catchTime,
      moment: `Watch rep ${slower.number} recover`,
    };
  const { rep, number } = first;
  return {
    headline: "Finish the recovery.",
    evidence: recoveryFrames(first),
    metric: {
      label: "Catch to stand",
      value: `${(rep.end - rep.catchTime).toFixed(1)} s`,
    },
    observation: `On rep ${number}, I saw you receive the clean with bent knees and stand up with your hands still at shoulder height. The catch-to-stand took about ${(rep.end - rep.catchTime).toFixed(1)} s.`,
    cue: "Repeat that sequence. Turn your elbows through as you receive the bar and keep the rack in place until you finish standing.",
    time: rep.catchTime,
    moment: "Watch the catch",
  };
}

function recoveryFrames(item) {
  return [
    moment(item, "Catch", item.rep.catchTime),
    moment(
      item,
      "Standing finish",
      item.rep.end,
      `Recovered in ${(item.rep.end - item.rep.catchTime).toFixed(2)} s`,
    ),
  ];
}

function loweringFrames(item) {
  return [
    moment(item, "Start of descent", item.rep.start),
    moment(
      item,
      "Bottom",
      item.rep.bottom,
      `Lowered in ${(item.rep.bottom - item.rep.start).toFixed(2)} s`,
    ),
  ];
}

function strengthFeedback(exercise, reps) {
  const squat = exercise.joint === "knee";
  const first = reps[0];
  const depth = (item) =>
    item.frames.find((f) => f.time === item.rep.bottom)?.limb?.angle;
  const descent = (item) => item.rep.bottom - item.rep.start;
  // Compare the athlete to their own first measured rep, allowing for the
  // sampling interval and the uncertainty of a single-camera joint angle.
  for (const later of reps.slice(1)) {
    const change = depth(later) - depth(first);
    if (change >= 15)
      return {
        headline: "Repeat your depth.",
        evidence: [first, later].map((item) =>
          moment(item, "Bottom", item.rep.bottom),
        ),
        metric: {
          label: "Difference at the bottom",
          value: `${Math.round(change)}°`,
        },
        observation: `At the bottom of rep ${later.number}, your ${exercise.joint} showed about ${Math.round(change)}° less bend than on rep ${first.number}.`,
        cue: squat
          ? `Compare your hip and knee position in the two bottom frames. If the depth on rep ${first.number} felt comfortable, use it as your reference through the last squat.`
          : `Use the bottom frame of rep ${first.number} as a reference. On the next set, aim to bring your chest to that same comfortable height before pressing back up.`,
        time: later.rep.start,
        moment: `Watch rep ${later.number}`,
      };
    if (
      descent(first) - descent(later) >= 0.375 &&
      descent(later) <= 0.7 * descent(first)
    )
      return {
        headline: "Control the descent.",
        evidence: [first, later].flatMap(loweringFrames),
        metric: {
          label: "Later rep descent",
          value: `${descent(later).toFixed(1)} s`,
        },
        observation: `You lowered for about ${descent(first).toFixed(1)} s on rep ${first.number} and ${descent(later).toFixed(1)} s on rep ${later.number}.`,
        cue: `If the lowering phase on rep ${first.number} felt controlled, use its ${descent(first).toFixed(1)} s rhythm as your reference on the last ${squat ? "squat" : "push-up"}. Compare the start and bottom frames to see how much sooner rep ${later.number} reached the bottom.`,
        time: later.rep.start,
        moment: `Watch rep ${later.number}`,
      };
  }
  if (reps.length >= 2) {
    const times = reps.map(descent);
    const fastest = Math.min(...times);
    const slowest = Math.max(...times);
    return {
      headline: "Set your rhythm.",
      evidence: [
        ...new Set([
          reps[times.indexOf(fastest)],
          reps[times.lastIndexOf(slowest)],
        ]),
      ].flatMap(loweringFrames),
      metric: {
        label: "Lowering time",
        value: `${fastest.toFixed(1)}–${slowest.toFixed(1)} s`,
      },
      observation: `Across ${reps.length} tracked reps, your lowering phase ranged from about ${fastest.toFixed(1)} to ${slowest.toFixed(1)} s.`,
      cue: squat
        ? "Pick a lowering rhythm and a comfortable depth for the first squat. Aim to repeat both on the last rep."
        : "Use the first push-up to set your rhythm and chest height at the bottom. Carry those through the final rep.",
      time: first.rep.start,
      moment: `Watch rep ${first.number}`,
    };
  }
  return {
    headline: "Repeat the first rep.",
    evidence: loweringFrames(first),
    metric: { label: "Lowering time", value: `${descent(first).toFixed(1)} s` },
    observation: `On rep ${first.number}, you lowered for about ${descent(first).toFixed(1)} s before ${squat ? "standing back up" : "pressing back up"}.`,
    cue: squat
      ? "Use that rep as your reference. Lower to a repeatable depth, then push the floor away as you stand."
      : "Use that rep as your reference. Lower your chest under control, then press the floor away while keeping your body moving together.",
    time: first.rep.start,
    moment: `Watch rep ${first.number}`,
  };
}

export function coachSet(exercise, frames, markers) {
  if (!exercise.landmarks)
    return {
      headline: "Compare two reps.",
      observation:
        "This exercise uses manual markers. I can help you compare the reps you mark.",
      cue: "Mark the first and last rep. Compare their range of motion and lowering pace, then pick one of those to keep consistent next set.",
    };
  const clean = exercise.name === "Power clean";
  const detected = markers.filter((rep) => !rep.manual);
  const reliable = detected
    .map((rep) => {
      const start = clean ? rep.catchTime : rep.start;
      const segment = frames.filter(
        (f) => f.time >= start && f.time <= rep.end,
      );
      const tracked = segment.filter((f) =>
        clean ? Number.isFinite(f.kneeAngle) : Number.isFinite(f.limb?.angle),
      );
      return {
        rep,
        number: markers.indexOf(rep) + 1,
        frames: segment,
        reliable: tracked.length >= 3 && tracked.length >= 0.8 * segment.length,
      };
    })
    .filter((item) => item.reliable);
  if (reliable.length)
    return clean
      ? cleanFeedback(reliable)
      : strengthFeedback(exercise, reliable);
  const visible = frames.filter((f) =>
    clean ? Number.isFinite(f.kneeAngle) : Number.isFinite(f.limb?.angle),
  );
  if (!frames.length || visible.length < frames.length * 0.7 || detected.length)
    return {
      headline: "Adjust the camera.",
      observation: `I couldn't track your ${clean ? "catch and standing position" : exercise.joint + " through a full rep"} clearly enough to give a technique cue.`,
      cue: clean
        ? "Place the camera around hip height, slightly forward of the plates. Keep your near wrist, knee and foot in view from the floor to the standing finish."
        : exercise.setup,
    };
  if (!clean && visible.every((f) => f.limb.angle > exercise.bent)) {
    const lowest = visible.reduce((a, b) =>
      a.limb.angle <= b.limb.angle ? a : b,
    );
    return {
      evidence: [{ phase: "Smallest visible angle", time: lowest.time }],
      headline: "Capture the full range.",
      observation: `Your smallest visible ${exercise.joint} angle was about ${Math.round(lowest.limb.angle)}°. Coach didn't detect the bottom of a ${exercise.name.toLowerCase()}.`,
      cue: "Check the selected exercise and film one complete rep side-on, including the top and bottom, using your usual range of motion.",
    };
  }
  if (clean) {
    const bentRack = visible.find(
      (f) => f.rack && f.aboveParallel && f.kneeAngle <= 160,
    );
    if (bentRack) {
      const upright = visible.find(
        (f) =>
          f.time > bentRack.time &&
          f.rack &&
          f.aboveParallel &&
          f.kneeAngle >= 165,
      );
      const evidence = [
        { phase: "Bent-knee rack position", time: bentRack.time },
      ];
      if (upright)
        evidence.push({ phase: "Upright rack position", time: upright.time });
      return {
        headline: "Capture the full clean.",
        evidence,
        observation: `At ${bentRack.time.toFixed(2)} s, I tracked your hands near shoulder height and estimated a ${Math.round(bentRack.kneeAngle)}° knee angle. I couldn't verify a complete clean from the low start through the standing finish.`,
        cue: upright
          ? "The marked frames show two rack positions. Check the lead-in on replay and start your next recording with your hands visible at or below your knees."
          : "Check the marked rack position on replay. Keep the camera running and your near wrist, knee and ankle visible as you finish standing.",
      };
    }
  }
  return {
    headline: "Capture the full rep.",
    observation: clean
      ? "I couldn't follow a complete pull, catch and standing finish in order."
      : `I couldn't follow a complete ${exercise.name.toLowerCase()} from the top, through the bottom and back up.`,
    cue: clean
      ? "Start the clip before the pull and keep recording until you're fully standing with the bar racked."
      : "Start recording at the top and let the final rep finish on camera so I can compare both phases.",
  };
}
