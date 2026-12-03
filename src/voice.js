import { exercises } from "./exercises.js";
import { parseLog } from "./voice-log.js";

const numbers =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );

function normalizeSpeech(transcript) {
  return transcript
    .toLowerCase()
    .replace(/push[-‐‑]up/g, "push up")
    .replace(/(?<=[a-z])[-‐‑](?=[a-z])/g, " ")
    .replace(/\b\d{1,3}(?:,\d{3})+\b/g, (group) => group.replaceAll(",", ""))
    .replace(/\.(?!\d)|[!?,:;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const spokenExercises = new Map(
  Object.entries(exercises).map(([id, exercise]) => [
    normalizeSpeech(exercise.name),
    id,
  ]),
);
for (const [phrase, id] of [
  ["other", "other"],
  ["approach jump", "running-jump"],
  ["pushup", "push-up"],
  ["curl", "biceps-curl"],
  ["bicep curl", "biceps-curl"],
  ["rdl", "romanian-deadlift"],
  ["r d l", "romanian-deadlift"],
  ["romanian dead lift", "romanian-deadlift"],
]) {
  spokenExercises.set(phrase, id);
}
export const exercisePhrases = [...spokenExercises.keys()];

export function parseCommand(transcript) {
  const text = normalizeSpeech(transcript);
  if (text.startsWith("log ")) return parseLog(text, spokenExercises);
  const start = /^start (?:a |the )?(?:(.+) )?set$/.exec(text);
  if (start && (!start[1] || spokenExercises.has(start[1]))) {
    return { action: "start", exercise: spokenExercises.get(start[1]) };
  }
  if (/^(end|stop) (the )?set$/.test(text)) return { action: "end" };
  if (/^repeat (the )?cue$/.test(text)) return { action: "repeat-cue" };
  const replay = /^replay rep (\d+|[a-z]+)$/.exec(text);
  if (replay) {
    const number = Number(replay[1]) || numbers.indexOf(replay[1]) + 1;
    if (Number.isSafeInteger(number) && number > 0)
      return { action: "replay", number };
  }
  return null;
}

export function setupVoice(button, feedback, run, speaker) {
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  let standby = "Listening for “Hey Coach”.";
  const commandWindowMs = 8000;
  let deadline = 0;
  let wakeTimer;

  function clearWake() {
    clearTimeout(wakeTimer);
    deadline = 0;
  }

  function hear(transcript) {
    if (speaker?.speaking) return;
    const text = normalizeSpeech(transcript);
    if (!text) return;
    const wake = /^hey coach(?: (.*))?$/.exec(text);
    if (!wake && Date.now() >= deadline) return;
    clearWake();
    if (wake && !wake[1]) {
      deadline = Date.now() + commandWindowMs;
      feedback.textContent = "Listening for your command…";
      wakeTimer = setTimeout(() => {
        clearWake();
        feedback.textContent = standby;
      }, commandWindowMs);
      return;
    }
    const command = parseCommand(wake ? wake[1] : text);
    if (!command) {
      feedback.textContent = "Command unclear. Say “Hey Coach” to try again.";
      if ((wake ? wake[1] : text).startsWith("log "))
        speaker?.play("log-retry");
      return;
    }
    feedback.textContent = standby;
    run(command);
  }

  let session;
  let recognition;
  let preferLocal = !Recognition;
  function stop(message) {
    speaker?.stop();
    const native = recognition;
    recognition = null;
    session?.abort();
    session = null;
    native?.abort();
    clearWake();
    button.setAttribute("aria-pressed", "false");
    button.textContent = "Enable voice";
    feedback.textContent = message;
  }

  async function listenLocally(signal) {
    preferLocal = true;
    clearWake();
    const native = recognition;
    recognition = null;
    native?.abort();
    standby = "Listening on this device for “Hey Coach”.";
    feedback.textContent =
      "Starting on-device voice. Allow microphone access if prompted…";
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
      stop(
        "On-device voice requires a browser with microphone support. Open Coach on localhost or HTTPS in Chrome or Edge.",
      );
      return;
    }
    const fail = (message) => {
      if (!signal.aborted) stop(message);
    };
    try {
      const { startLocalVoice } = await import("./local-voice.js");
      if (signal.aborted) return;
      await startLocalVoice({
        signal,
        suppressInput: () => speaker?.speaking,
        onReady: () => {
          if (!signal.aborted) feedback.textContent = standby;
        },
        onText: hear,
        onError: fail,
      });
    } catch (error) {
      if (error.name === "NotAllowedError")
        fail(
          "Microphone access was denied. Allow the microphone for Coach, then enable voice again.",
        );
      else if (
        error.name === "NotFoundError" ||
        error.name === "NotReadableError"
      )
        fail(
          "Could not open the microphone. Check your input device and enable voice again.",
        );
      else
        fail(
          "On-device voice could not start. Restart Coach, then enable voice again.",
        );
    }
  }

  button.onclick = () => {
    if (session) return stop("Voice is off.");
    // A tap unlocks later hands-free playback once analysis finishes.
    speaker?.unlock().catch(() => {});
    session = new AbortController();
    const { signal } = session;
    button.setAttribute("aria-pressed", "true");
    button.textContent = "Turn voice off";
    if (preferLocal) return listenLocally(signal);

    const native = new Recognition();
    recognition = native;
    native.lang = "en-US";
    native.continuous = true;
    native.interimResults = false;
    const start = () => {
      try {
        native.start();
      } catch {
        listenLocally(signal);
      }
    };
    native.onstart = () => {
      if (recognition === native && !deadline) feedback.textContent = standby;
    };
    native.onend = () => {
      if (recognition === native) start();
    };
    native.onerror = ({ error }) => {
      if (recognition !== native || error === "no-speech") return;
      if (error === "network" || error === "service-not-allowed")
        listenLocally(signal);
      else stop("Voice stopped (" + error + ").");
    };
    native.onresult = (event) => {
      if (recognition !== native) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) hear(result[0].transcript);
      }
    };
    start();
  };
}
