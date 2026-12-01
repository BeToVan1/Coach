function cleanFeedback(reps) {
  // A single noisy knee estimate can look like an extra dip. Look for two
  // neighboring rack measurements showing the change before cueing it.
  for (const { rep, number, frames } of reps) {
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
          metric: {
            label: "Extra knee bend after catch",
            value: `${extraBend}°`,
          },
          observation: `On rep ${number}, your knees continued to bend after the catch. The camera measured about ${extraBend}° more bend before you stood up.`,
          cue: "Meet the bar with your elbows through, let your legs absorb the catch, then drive up with your chest and elbows rising together.",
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
      metric: {
        label: "Catch to stand",
        value: `${recovery(slower).toFixed(1)} s`,
      },
      observation: `From the catch to standing, rep ${slower.number} took about ${recovery(slower).toFixed(1)} s versus ${recovery(first).toFixed(1)} s on rep ${first.number}.`,
      cue: "On the next set, settle the bar on your shoulders, keep your elbows up and drive through the floor. Aim for the same smooth recovery each rep.",
      time: slower.rep.catchTime,
      moment: `Watch rep ${slower.number} recover`,
    };
  const { rep, number } = first;
  return {
    headline: "Finish the recovery.",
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
        metric: {
          label: "Difference at the bottom",
          value: `${Math.round(change)}°`,
        },
        observation: `At the bottom of rep ${later.number}, your ${exercise.joint} showed about ${Math.round(change)}° less bend than on rep ${first.number}.`,
        cue: squat
          ? "Choose a comfortable squat depth you can repeat. Lower under control and use the first rep as your depth reference."
          : "Lower your chest to the same comfortable height each time. Use the first rep as your reference as you press back up.",
        time: later.rep.start,
        moment: `Watch rep ${later.number}`,
      };
    if (
      descent(first) - descent(later) >= 0.375 &&
      descent(later) <= 0.7 * descent(first)
    )
      return {
        headline: "Control the descent.",
        metric: {
          label: "Later rep descent",
          value: `${descent(later).toFixed(1)} s`,
        },
        observation: `You lowered for about ${descent(first).toFixed(1)} s on rep ${first.number} and ${descent(later).toFixed(1)} s on rep ${later.number}.`,
        cue: squat
          ? "Give the last few squats the same controlled descent as the first. Pick a rhythm you can carry through the whole set."
          : "Keep the lowering phase deliberate as the set goes on. Match the rhythm of your first push-up before pressing back up.",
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
    .map((rep, index) => {
      const start = clean ? rep.catchTime : rep.start;
      const segment = frames.filter(
        (f) => f.time >= start && f.time <= rep.end,
      );
      const tracked = segment.filter((f) =>
        clean ? Number.isFinite(f.kneeAngle) : Number.isFinite(f.limb?.angle),
      );
      return {
        rep,
        number: index + 1,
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
  if (!clean && visible.every((f) => f.limb.angle > exercise.bent))
    return {
      headline: "Capture the full range.",
      observation: `Your smallest visible ${exercise.joint} angle was about ${Math.round(visible.reduce((min, f) => Math.min(min, f.limb.angle), 180))}°. Coach didn't detect the bottom of a ${exercise.name.toLowerCase()}.`,
      cue: "Check the selected exercise and film one complete rep side-on, including the top and bottom, using your usual range of motion.",
    };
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
