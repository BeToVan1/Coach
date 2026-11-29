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
      "Frame your whole lift, including the bar. Mark each rep during replay.",
  },
  other: {
    name: "Other exercise",
    setup:
      "Frame the movement you want to review. Mark each rep during replay.",
  },
};
