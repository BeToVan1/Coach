import { measurePowerClean, countPowerCleans } from "./power-clean.js";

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
    landmarks: [
      [11, 13, 15],
      [12, 14, 16],
    ],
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
  other: {
    name: "Other exercise",
    setup:
      "Frame the movement you want to review. Mark each rep during replay.",
  },
};
