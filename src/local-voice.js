import { exercisePhrases } from "./voice.js";
import { logVocabulary } from "./voice-log.js";
import { Model } from "vosk-browser";

// Include an unknown-word alternative so unrelated speech can be rejected.
const grammar = JSON.stringify([
  "hey coach",
  ...exercisePhrases.map((phrase) => `start a ${phrase} set`),
  "start other set",
  "start the set",
  "end the set",
  "stop the set",
  "repeat the cue",
  "repeat cue",
  "replay rep",
  ...logVocabulary,
  "hey coach log lunch six hundred calories and thirty five grams of protein",
  "hey coach log that set at one hundred thirty five pounds",
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty",
  "[unk]",
]);

export async function startLocalVoice({
  signal,
  onReady,
  onText,
  onError,
  suppressInput,
}) {
  let stream, context, model, recognizer, capture, timeout;
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timeout);
      stream?.getTracks().forEach((track) => track.stop());
      if (capture) capture.port.onmessage = null;
      if (context) context.close().catch(() => {});
      model?.terminate();
    },
    { once: true },
  );
  signal.throwIfAborted();
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  if (signal.aborted) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  stream.getAudioTracks()[0].onended = () =>
    onError("Microphone disconnected. Reconnect it and enable voice again.");
  context = new AudioContext({ sampleRate: 16000 });
  await context.resume();
  if (signal.aborted) return;
  await context.audioWorklet.addModule("/voice-capture.js");
  if (signal.aborted) return;
  const source = context.createMediaStreamSource(stream);
  capture = new AudioWorkletNode(context, "voice-capture");
  const modelError = () =>
    onError(
      "Local speech model could not load. Restart Coach to prepare its voice files, then enable voice again.",
    );
  model = new Model(new URL("/voice-en-0.15.tar.gz", location.href).href, -1);
  timeout = setTimeout(modelError, 90000);
  model.on("error", modelError);
  model.on("load", ({ result }) => {
    clearTimeout(timeout);
    if (signal.aborted) return;
    if (!result) return modelError();
    try {
      recognizer = new model.KaldiRecognizer(context.sampleRate, grammar);
      recognizer.on("error", () =>
        onError("Local speech recognition stopped. Enable voice to retry."),
      );
      recognizer.on("result", ({ result }) => {
        if (!signal.aborted && result.text) onText(result.text);
      });
      capture.port.onmessage = ({ data }) => {
        if (suppressInput?.()) data.fill(0);
        recognizer.acceptWaveformFloat(data, context.sampleRate);
      };
      source.connect(capture);
      // The worklet writes silence to its output. Keep the microphone graph running.
      capture.connect(context.destination);
      onReady();
    } catch {
      onError(
        "Local speech recognition could not start. Enable voice to retry.",
      );
    }
  });
}
