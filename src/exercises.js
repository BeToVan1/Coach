import { measurePowerClean, countPowerCleans } from "./power-clean.js";
import {
  measureRunningJump,
  countRunningJumps,
  jumpPhases,
  coachRunningJump,
} from "./running-jump.js";

const armLandmarks = [
  [11, 13, 15],
  [12, 14, 16],
];

export const exercises = {
  squat: {
    name: "Squat",
    setup: "Stand side-on with your hip, knee and ankle in frame.",
    limb: "Leg",
    joint: "knee",
    landmarks: [
      [23, 25, 27],
      [24, 26, 28],
    ],
    outside: "Hip, knee or ankle outside frame",
    extended: 158,
    bent: 112,
  },
  "push-up": {
    name: "Push-up",
    setup:
      "Place the camera side-on. Start at the top with your shoulder, elbow and wrist in view.",
    limb: "Arm",
    joint: "elbow",
    landmarks: armLandmarks,
    outside: "Shoulder, elbow or wrist outside frame",
    extended: 155,
    bent: 100,
  },
  "power-clean": {
    name: "Power clean",
    setup:
      "Frame your whole body from the side or a slight angle. Start with hands at or below the knees and keep your wrists and legs visible through the catch and stand.",
    framesPerSecond: 16,
    measure: measurePowerClean,
    count: countPowerCleans,
    limb: "Body",
    outside: "Wrist, elbow, shoulder, hip, knee or ankle outside frame",
    landmarks: [
      [15, 13, 11, 23, 25, 27],
      [16, 14, 12, 24, 26, 28],
    ],
  },
  "romanian-deadlift": {
    name: "Romanian deadlift",
    setup:
      "Film side-on with shoulder, hip and knee visible. Start standing, hinge at the hips, then stand tall.",
    limb: "Hip",
    joint: "hip",
    landmarks: [
      [11, 23, 25],
      [12, 24, 26],
    ],
    outside: "Shoulder, hip or knee outside frame",
    extended: 158,
    bent: 120,
    bentAtKneeHeight: 145,
    phases: ["Standing", "Deepest hinge", "Stand"],
    trainingCue: "Send your hips back and keep the weight close as you lower.",
  },
  "bench-press": {
    name: "Bench press",
    setup:
      "Film from bench height with shoulder, elbow and wrist visible past the plates. Start with arms extended above your chest.",
    limb: "Arm",
    joint: "elbow",
    landmarks: armLandmarks,
    outside: "Shoulder, elbow or wrist outside frame",
    extended: 155,
    bent: 105,
    extensionDirection: "up",
    phases: ["Arms extended", "Bottom of press", "Press up"],
    trainingCue: "Lower under control to a repeatable depth, then press up.",
  },
  "biceps-curl": {
    name: "Biceps curl",
    setup:
      "Film side-on with your near arm visible. Curl both arms together, starting with your hands down.",
    limb: "Arm",
    joint: "elbow",
    landmarks: armLandmarks,
    outside: "Shoulder, elbow or wrist outside frame",
    extended: 150,
    bent: 75,
    extensionDirection: "down",
    flexionAtTop: true,
    phases: ["Arms down", "Top of curl", "Lower to start"],
    trainingCue: "Keep your upper arms still as you lower the weight.",
  },
  "running-jump": {
    name: "Running jump",
    discipline: "Athletic training",
    setup:
      "Use a fixed side view on level ground. Film one athlete’s last three steps, two-foot takeoff and landing. Keep shoes and hands in frame.",
    framesPerSecond: 24,
    limb: "Feet or hips",
    landmarks: [
      [23, 27, 29, 31],
      [24, 28, 30, 32],
    ],
    measure: measureRunningJump,
    count: countRunningJumps,
    replayPhases: jumpPhases,
    coach: coachRunningJump,
  },
  other: {
    name: "Other exercise",
    setup:
      "Frame the movement you want to review. Mark each rep during replay.",
  },
};
