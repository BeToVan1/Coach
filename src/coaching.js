import { loweringDuration, reachesBentPosition } from "./reps.js";
import { findMissedCleans } from "./power-clean.js";

function moment(item, phase, time, detail) {
  return { rep: item.rep, phase, time, detail };
}

function earlyPullFeedback(item, samples) {
  const { rep, number } = item;
  let previous, extended;
  for (const frame of samples) {
    if (frame.time < rep.start) continue;
    if (frame.time >= rep.catchTime) break;
    // Stop at turnover: elbow bend is expected once the bar is higher.
    if (frame.belowMidThigh === false) break;
    if (!frame.arm || !frame.belowMidThigh || !(frame.low || frame.pull)) {
      previous = extended = undefined;
      continue;
    }
    if (previous && (previous.arm.side !== frame.arm.side || frame.time - previous.time > 0.1)) {
      extended = previous = undefined;
    }
    if (previous) {
      if (previous.arm.angle >= 160 && frame.arm.angle >= 160) extended = frame;
      if (extended && previous.pull && frame.pull && frame.wristY < extended.wristY &&
          extended.arm.angle - Math.max(previous.arm.angle, frame.arm.angle) >= 20) {
        const start = Math.round(extended.arm.angle), end = Math.round(frame.arm.angle);
        const observation = `Rep ${number}: your ${frame.arm.side} elbow bent from about ${start}° to ${end}° while your hands were still below mid-thigh.`;
        const headline = "Next rep, keep your arms long and push through the floor.";
        return {
          assessment: observation, observation, headline, voiceClip: "clean-early-arm",
          cue: "Let your legs move the bar past your knees. Save the elbow turnover for when you pull under.",
          metric: { label: "Elbow angle during the pull", value: `${start}° → ${end}°` },
          time: frame.time, moment: "Watch the pull", framePhase: "Early arm bend",
          evidence: [
            { ...moment(item, "Arms long", extended.time, "Compare the upper arm and forearm here with the next frame."), joint: "elbow" },
            { ...moment(item, "Early arm bend", frame.time, "Your elbow has closed while the hand is still below mid-thigh."), joint: "elbow" },
          ],
        };
      }
    }
    previous = frame;
  }
}

function cleanFeedback(reps) {
  // A single noisy knee estimate can look like an extra dip. Look for two
  // neighboring rack measurements showing the change before cueing it.
  for (const item of reps) {
    const { rep, number, frames } = item;
    const caught = frames.find((f) => f.time === rep.catchTime);
    const catchAngle = caught?.kneeAngle;
    let previous;
    for (const frame of frames) {
      if (frame.time < rep.catchTime) continue;
      const deeper =
        frame.side === caught?.side && (frame.rack || frame.nearRack) &&
        catchAngle - frame.kneeAngle >= 18;
      if (deeper && previous && frame.time - previous.time <= 0.13) {
        // Use the smaller of the two confirmed changes for the reported bend.
        const settled =
          previous.kneeAngle >= frame.kneeAngle ? previous : frame;
        const extraBend = Math.round(catchAngle - settled.kneeAngle);
        const highReceive = settled.aboveParallel === true;
        return {
          voiceClip: "elbows-forward",
          headline: "Let your legs take the weight, then push the floor away to stand up.",
          assessment: `Rep ${number}: your knee angle went from about ${Math.round(catchAngle)}° to ${Math.round(settled.kneeAngle)}° as you settled into the catch.`,
          evidence: [
            moment(
              item,
              "Catch",
              rep.catchTime,
              "Start here to see how far you settle after receiving the bar.",
            ),
            moment(
              item,
              "After the catch",
              settled.time,
              highReceive
                ? "Hip above knee here, consistent with a power receiving position."
                : "Check hip height against knee height here.",
            ),
            standingFrame(item),
          ],
          metric: {
            label: "Extra knee bend after catch",
            value: `${extraBend}°`,
          },
          observation: `On rep ${number}, your knees continued to bend after the catch. The camera measured about ${extraBend}° more bend before you stood up.`,
          cue: "Bring your elbows through as the bar meets your shoulders, let your legs take the weight, then push the floor away. On replay, look for one smooth change of direction from receiving the bar to standing.",
          time: rep.catchTime,
          frameTime: settled.time,
          framePhase: "After the catch",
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
      voiceClip: "elbows-up",
      headline: "Next time, drive through the floor as soon as you settle into the catch.",
      assessment: `Rep ${slower.number} took longer to stand than rep ${first.number}.`,
      evidence: [first, slower].flatMap(recoveryFrames),
      metric: {
        label: "Catch to stand",
        value: `${recovery(slower).toFixed(1)} s`,
      },
      observation: `From the catch to standing, rep ${slower.number} took about ${recovery(slower).toFixed(1)} s versus ${recovery(first).toFixed(1)} s on rep ${first.number}.`,
      cue: `Watch rep ${slower.number} from the catch. If your elbows drop as you start to rise, drive them forward as you push through the floor on the next rep. Look for your chest and hips to rise together.`,
      time: slower.rep.catchTime,
      moment: `Watch rep ${slower.number} recover`,
    };
  const { rep, number } = first;
  const finishAngle = first.frames.find(frame => frame.time === rep.end)?.kneeAngle;
  return {
    voiceClip: "stand-tall",
    headline: "On the next one, hold the bar on your shoulders for a beat before you lower it.",
    assessment: Number.isFinite(finishAngle)
      ? `Rep ${number}: you stood up to about ${Math.round(finishAngle)}° at the knee with your hands still at shoulder height.`
      : `You finished rep ${number} with your hands still at shoulder height.`,
    evidence: recoveryFrames(first),
    metric: {
      label: "Catch to stand",
      value: `${(rep.end - rep.catchTime).toFixed(1)} s`,
    },
    observation: `On rep ${number}, I saw you receive the clean with bent knees and stand up with your hands still at shoulder height. The catch-to-stand took about ${(rep.end - rep.catchTime).toFixed(1)} s.`,
    cue: "Use that brief hold to check your balance at the top. Look for the same steady finish on your next rep.",
    time: rep.end,
    framePhase: "Standing finish",
    moment: "Watch the finish",
  };
}

function frontRackMoment(item) {
  const { rep, frames } = item;
  // Inspect the early receiving position after turnover. Require a short run
  // from the same arm before interpreting its height in the image.
  const start = rep.catchTime + 0.1;
  const stop = Math.min(rep.end, rep.catchTime + 0.5);
  const window = [];
  let firstView;
  for (const frame of frames) {
    if (frame.time < start) continue;
    if (frame.time > stop) break;
    const previous = window.at(-1);
    if (!frame.arm || !(frame.rack || frame.nearRack)) {
      window.length = 0;
      continue;
    }
    if (
      previous &&
      (previous.arm.side !== frame.arm.side || frame.time - previous.time > 0.1)
    )
      window.length = 0;
    window.push(frame);
    if (window.length < 3) continue;
    if (window.length > 3) window.shift();
    const middle = window[1];
    // Require both a visible drop and a downward slope for three frames.
    // The margin is a noise tolerance for a side view, not a target angle.
    const lowElbow = window.every((f) => f.arm.elbowBelowShoulder > 0.25 &&
      Number.isFinite(f.arm.tilt) && f.arm.tilt >= 25);
    const lowWrist = window.every((f) => f.arm.wristBelowShoulder > 0.15);
    const wristHeight =
      Math.abs(middle.arm.wristBelowShoulder) <= 0.15
        ? "near shoulder height"
        : middle.arm.wristBelowShoulder > 0
          ? "below shoulder height"
          : "above shoulder height";
    const elbowHeight =
      Math.abs(middle.arm.elbowBelowShoulder) <= 0.15
        ? "near shoulder height"
        : middle.arm.elbowBelowShoulder > 0
          ? "below the shoulder"
          : "above the shoulder";
    const side = middle.arm.side;
    let takeaway, cue;
    if (lowElbow) {
      takeaway = `Your ${side} elbow stayed low at the catch. Your upper arm pointed about ${Math.round(middle.arm.tilt)}° below level.`;
      cue =
        "Bring your elbows through as the bar meets your shoulders. Replay the catch and check whether your upper arm comes closer to level before you start standing.";
    } else if (lowWrist) {
      takeaway = `Your ${side} wrist stayed below shoulder height at the catch.`;
      cue =
        "On the next rep, bring your elbows forward and feel for the bar settling on the fronts of your shoulders. On replay, check that it reaches that shelf before you stand.";
    } else if (Math.abs(middle.arm.tilt) <= 15 && Math.abs(middle.arm.elbowBelowShoulder) <= 0.15) {
      takeaway = `Your ${side} elbow is up in this frame. Keep that position as you stand.`;
      cue =
        "Let the bar rest on the fronts of your shoulders and think “elbows forward” as you stand. Replay from the catch and look for your elbow to rise with your shoulder through the finish.";
    } else {
      takeaway = `Check your ${side} elbow through the turnover. This view doesn't show a sustained low elbow.`;
      cue =
        "If the elbow comes up as the bar settles, repeat that timing. If it stays down as you stand, aim to bring your elbows forward as the bar meets your shoulders.";
    }
    const view = {
      ...moment(
        item,
        "Front rack",
        middle.time,
        `${side === "left" ? "Left" : "Right"} arm · Elbow ${elbowHeight}, wrist ${wristHeight}. The ring marks the wrist and the dashed line marks shoulder height. Wrist bend is unclear from these landmarks.`,
      ),
      joint: "elbow",
      metric: lowElbow ? {
        label: "Upper arm at catch",
        value: `${Math.abs(Math.round(middle.arm.tilt))}° ${middle.arm.tilt >= 0 ? "below" : "above"} level`,
      } : undefined,
      takeaway,
      cue,
      correction: lowElbow
        ? "Next rep, bring your elbow through as the bar meets your shoulders."
        : lowWrist
          ? "Next rep, let the bar land on the fronts of your shoulders before you stand."
          : undefined,
      voiceClip: lowElbow ? "meet-the-bar" : lowWrist ? "front-rack" : undefined,
    };
    if (view.correction) return view;
    firstView ??= view;
  }
  return firstView;
}

function standingFrame(item) {
  const duration = (item.rep.end - item.rep.catchTime).toFixed(2);
  const finish = moment(
    item,
    "Standing finish",
    item.rep.end,
    `Recovered in ${duration} s with hands at shoulder height. This is a completed finish. Compare speed across reps at a similar load and receiving depth.`,
  );
  const points = item.frames.find(frame => frame.time === item.rep.end)?.limb?.points;
  if (points?.length === 6) finish.guide = [points[2], points[0]];
  return finish;
}

function recoveryFrames(item) {
  const catchFrame = item.frames.find(
    (frame) => frame.time === item.rep.catchTime,
  );
  const catchGuide = catchFrame?.aboveParallel
    ? "Your hip is above your knee at the detected catch, the receiving height to look for in a power clean."
    : "Check that the hip is above the knee at the lowest receiving position.";
  return [
    moment(item, "Catch", item.rep.catchTime, catchGuide),
    standingFrame(item),
  ];
}

function loweringFrames(item) {
  const { rep } = item;
  const curl = rep.top !== undefined;
  return [
    moment(
      item,
      curl ? "Top of curl" : "Start of descent",
      rep.top ?? rep.start,
      "Use this position as the start of your lowering rhythm.",
    ),
    moment(
      item,
      curl ? "Lower to start" : "Bottom",
      curl ? rep.end : rep.bottom,
      `Lowered in ${loweringDuration(rep).toFixed(2)} s. Compare this bottom position with your other reps from the same angle.`,
    ),
  ];
}

function strengthFeedback(exercise, reps) {
  const squat = exercise.joint === "knee";
  const turningPoint = exercise.phases?.[1] ?? "Bottom";
  const curl = exercise.flexionAtTop;
  const first = reps[0];
  const depth = (item) =>
    item.frames.find((f) => f.time === (item.rep.top ?? item.rep.bottom))?.limb
      ?.angle;
  const descent = (item) => loweringDuration(item.rep);
  // Compare the athlete to their own first measured rep, allowing for the
  // sampling interval and the uncertainty of a single-camera joint angle.
  for (const later of reps.slice(1)) {
    const change = depth(later) - depth(first);
    if (change >= 15)
      return {
        headline: curl
          ? `Match the curl range you used on rep ${first.number}.`
          : `Match rep ${first.number}’s depth if it felt comfortable.`,
        assessment: `Your range shortened on rep ${later.number}.`,
        evidence: [first, later].map((item) =>
          moment(
            item,
            turningPoint,
            item.rep.top ?? item.rep.bottom,
            item === first
              ? "Reference range for this set."
              : "Less joint bend here than in the reference rep.",
          ),
        ),
        metric: {
          label: `Difference at the ${turningPoint.toLowerCase()}`,
          value: `${Math.round(change)}°`,
        },
        observation: `At the ${turningPoint.toLowerCase()} of rep ${later.number}, your ${exercise.joint} showed about ${Math.round(change)}° less bend than on rep ${first.number}.`,
        cue:
          exercise.trainingCue ??
          (squat
            ? `Compare your hip and knee position in the two bottom frames. If the depth on rep ${first.number} felt comfortable, use it as your reference through the last squat.`
            : `Use the bottom frame of rep ${first.number} as a reference. On the next set, aim to bring your chest to that same comfortable height before pressing back up.`),
        time: later.rep.top ?? later.rep.start,
        moment: `Watch rep ${later.number}`,
      };
    if (
      descent(first) - descent(later) >= 0.375 &&
      descent(later) <= 0.7 * descent(first)
    )
      return {
        headline: `Match rep ${first.number}’s lowering pace.`,
        assessment: `Rep ${later.number} lowered faster than rep ${first.number}.`,
        evidence: [first, later].flatMap(loweringFrames),
        metric: {
          label: "Later rep descent",
          value: `${descent(later).toFixed(1)} s`,
        },
        observation: `You lowered for about ${descent(first).toFixed(1)} s on rep ${first.number} and ${descent(later).toFixed(1)} s on rep ${later.number}.`,
        cue: `If the lowering phase on rep ${first.number} felt controlled, use its ${descent(first).toFixed(1)} s rhythm as your reference on the last ${exercise.name.toLowerCase()}. Compare the start and bottom frames to see how much sooner rep ${later.number} reached the bottom.`,
        time: later.rep.start,
        moment: `Watch rep ${later.number}`,
      };
  }
  if (reps.length >= 2) {
    const times = reps.map(descent);
    const fastest = Math.min(...times);
    const slowest = Math.max(...times);
    return {
      headline: "Keep the same lowering rhythm from first rep to last.",
      assessment:
        slowest - fastest <= 0.25
          ? "Your lowering pace was repeatable."
          : "Your lowering pace varied across the set.",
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
      cue:
        exercise.trainingCue ??
        (squat
          ? "Pick a lowering rhythm and a comfortable depth for the first squat. Aim to repeat both on the last rep."
          : "Use the first push-up to set your rhythm and chest height at the bottom. Carry those through the final rep."),
      time: first.rep.top ?? first.rep.start,
      moment: `Watch rep ${first.number}`,
    };
  }
  return {
    headline:
      exercise.trainingCue ??
      "Use this rep’s depth and pace as your reference.",
    assessment: "One complete rep tracked.",
    evidence: loweringFrames(first),
    metric: { label: "Lowering time", value: `${descent(first).toFixed(1)} s` },
    observation: `On rep ${first.number}, the lowering phase took about ${descent(first).toFixed(1)} s.`,
    cue:
      exercise.trainingCue ??
      (squat
        ? "Use that rep as your reference. Lower to a repeatable depth, then push the floor away as you stand."
        : "Use that rep as your reference. Lower your chest under control, then press the floor away while keeping your body moving together."),
    time: first.rep.start,
    moment: `Watch rep ${first.number}`,
  };
}

export function coachSet(exercise, frames, markers) {
  if (exercise.coach) return exercise.coach(exercise, frames, markers);
  if (!exercise.landmarks)
    return {
      headline: "Mark your first and last reps to compare depth.",
      assessment: "This exercise uses manual rep markers.",
      observation:
        "This exercise uses manual markers. I can help you compare the reps you mark.",
      cue: "Mark the first and last rep. Compare their range of motion and lowering pace, then pick one of those to keep consistent next set.",
    };
  const clean = exercise.name === "Power clean";
  const detected = markers.filter((rep) => !rep.manual);
  if (clean) {
    const misses = findMissedCleans(frames).filter(
      (miss) =>
        !detected.some((rep) => rep.start <= miss.end && rep.end >= miss.start),
    );
    const miss = misses.at(-1);
    if (miss) {
      const releaseAngle = frames.find(frame => frame.time === miss.release)?.kneeAngle;
      return {
        assessment: Number.isFinite(releaseAngle)
          ? `Likely missed clean. Your hands dropped with your knees still bent at about ${Math.round(releaseAngle)}°.`
          : "Likely missed clean. Your hands dropped before you stood up.",
        headline:
          "Let's go a little lighter on the next one. Keep those elbows forward as you stand up.",
        observation: `Your hands reached shoulder height at ${miss.catchTime.toFixed(2)} s and dropped at ${miss.release.toFixed(2)} s while your knees were still bent.`,
        cue: "The load may be too heavy for a repeatable power clean today. On a lighter single, meet the bar on your shoulders with elbows forward, then push through the floor to stand. Add weight once you can repeat that finish. A single camera view cannot separate load from timing or balance.",
        time: miss.catchTime,
        frameTime: miss.release,
        framePhase: "Unfinished recovery",
        moment: "Replay the attempt",
        evidence: [
          {
            phase: "Receiving position",
            time: miss.catchTime,
            detail:
              "Hands reached shoulder height with knees bent. Watch how the receiving position changes from here.",
          },
          {
            phase: "Unfinished recovery",
            time: miss.release,
            detail:
              "Hands moved down from the rack while the knees were still bent.",
          },
        ],
      };
    }
  }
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
  if (reliable.length) {
    if (!clean) return strengthFeedback(exercise, reliable);
    const pull = reliable.map(item => earlyPullFeedback(item, frames)).find(Boolean);
    const feedback = pull ?? cleanFeedback(reliable);
    const racks = reliable.map(frontRackMoment).filter(Boolean);
    feedback.evidence.push(...racks);
    const focus = racks.find((m) => m.correction) ?? racks[0];
    if (focus?.correction) {
      feedback.headline = focus.correction;
      feedback.voiceClip = focus.voiceClip;
      feedback.assessment = focus.takeaway;
      feedback.observation = `Rep ${markers.indexOf(focus.rep) + 1} · ${focus.takeaway}`;
      feedback.cue = focus.cue;
      feedback.metric = focus.metric;
      feedback.time = focus.time;
      feedback.frameTime = focus.time;
      feedback.framePhase = focus.phase;
      feedback.moment = "Watch the catch";
    }
    feedback.frontRack = focus
      ? `Rep ${markers.indexOf(focus.rep) + 1} · ${focus.takeaway} ${focus.cue}`
      : "The arm was unclear during the catch. Film slightly ahead of a side view so the near shoulder, elbow and wrist stay visible past the plate.";
    return feedback;
  }
  const visible = frames.filter((f) =>
    clean ? Number.isFinite(f.kneeAngle) : Number.isFinite(f.limb?.angle),
  );
  if (!frames.length || visible.length < frames.length * 0.7 || detected.length)
    return {
      headline: clean
        ? "Keep your near wrist, knee and foot in view."
        : exercise.joint === "hip"
          ? "Keep shoulder, hip and knee in the side view."
          : exercise.joint === "knee"
            ? "Film side-on with hip, knee and ankle visible."
            : "Film side-on with shoulder, elbow and wrist visible.",
      assessment: "Tracking was too patchy to judge this set.",
      observation: `I couldn't track your ${clean ? "catch and standing position" : exercise.joint + " through a full rep"} clearly enough to give a technique cue.`,
      cue: clean
        ? "Place the camera around hip height, slightly forward of the plates. Keep your near wrist, knee and foot in view from the floor to the standing finish."
        : exercise.setup,
    };
  if (!clean && visible.every((f) => !reachesBentPosition(f, exercise))) {
    const lowest = visible.reduce((a, b) =>
      a.limb.angle <= b.limb.angle ? a : b,
    );
    return {
      evidence: [{ phase: "Smallest visible angle", time: lowest.time }],
      headline: "Film one full rep from the side.",
      assessment: exercise.flexionAtTop
        ? "The top of the curl was unclear."
        : "The bottom of the rep was unclear.",
      observation: `Your smallest visible ${exercise.joint} angle was about ${Math.round(lowest.limb.angle)}°. Coach didn't detect the ${exercise.flexionAtTop ? "top" : "bottom"} of a ${exercise.name.toLowerCase()}.`,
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
        headline: upright
          ? "Start filming before the bar leaves the floor."
          : "Keep filming until you finish standing.",
        assessment: "Rack position visible. Full clean unconfirmed.",
        evidence,
        observation: `At ${bentRack.time.toFixed(2)} s, I tracked your hands near shoulder height and estimated a ${Math.round(bentRack.kneeAngle)}° knee angle. I couldn't verify a complete clean from the low start through the standing finish.`,
        cue: upright
          ? "The marked frames show two rack positions. Check the lead-in on replay and start your next recording with your hands visible at or below your knees."
          : "Check the marked rack position on replay. Keep the camera running and your near wrist, knee and ankle visible as you finish standing.",
      };
    }
  }
  return {
    headline: clean
      ? "Film from the floor to the standing finish."
      : exercise.flexionAtTop
        ? "Start with your arm down and film the full curl."
        : "Start at the top and film through the finish.",
    assessment: "No complete rep detected.",
    observation: clean
      ? "I couldn't follow a complete pull, catch and standing finish in order."
      : `I couldn't follow a complete ${exercise.name.toLowerCase()} from the starting position and back.`,
    cue: clean
      ? "Start the clip before the pull and keep recording until you're fully standing with the bar racked."
      : exercise.trainingCue
        ? exercise.setup
        : "Start recording at the top and let the final rep finish on camera so I can compare both phases.",
  };
}
