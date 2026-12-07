import { showEvidence, updateEvidenceLabels } from "./evidence.js";
import { coachSet } from "./coaching.js";
import { captureFrames, frameAt, framePlayer } from "./webcam.js";
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { fixWebmDuration } from "@fix-webm-duration/fix";
import { countReps, measureJoint, loweringDuration } from "./reps.js";
import { exercises } from "./exercises.js";
import { setupVoice } from "./voice.js";
import { receiptAudio } from "./voice-log.js";
import { createCoachSpeaker, cueClip } from "./coach-speaker.js";
import { setupDailyLog } from "./daily-log.js";

const el = (id) => document.getElementById(id);
const video = el("video");
const canvas = el("overlay");
const dailyLog = setupDailyLog();
let currentCue;
const speaker = createCoachSpeaker((id, error) => {
  el("hear-cue").textContent =
    id && id === currentCue ? "Stop cue" : "Hear cue";
  el("speech-status").textContent = error ?? (id ? "Coach is speaking." : "");
});
function announce(id) {
  if (el("voice").getAttribute("aria-pressed") === "true") speaker.play(id);
}
const status = (message) => {
  if (clipUrl) feedbackStatus = message;
  if (!clipUrl || document.body.dataset.view === "feedback")
    el("status").textContent = message;
};
const sampleInterval = (exercise) => 1 / (exercise.framesPerSecond ?? 8);
let feedbackStatus = "";
let selectedRep;
let stream,
  recorder,
  clipUrl,
  samples = [],
  markers = [];
const selector = el("exercise");
const setupHints = el("setup");
for (const [id, exercise] of Object.entries(exercises)) {
  const hint = document.createElement("p");
  hint.id = "setup-" + id;
  hint.textContent = exercise.setup;
  setupHints.append(hint);
  selector.add(
    new Option(exercise.name + (exercise.landmarks ? "" : " (manual)"), id),
  );
}
function showSetup() {
  const activeHint = "setup-" + selector.value;
  for (const hint of setupHints.children) {
    hint.setAttribute("aria-hidden", String(hint.id !== activeHint));
  }
  selector.setAttribute("aria-describedby", activeHint);
  updateHeading();
}
function updateHeading() {
  const view = document.body.dataset.view;
  if (view === "log") {
    el("discipline").textContent = "Training journal";
    el("page-title").textContent = "Daily log";
    return;
  }
  const exercise =
    view === "feedback" ? activeExercise : exercises[selector.value];
  el("discipline").textContent =
    exercise.discipline ??
    (exercise === exercises["power-clean"]
      ? "Olympic weightlifting"
      : exercise === exercises.other
        ? "General training"
        : "Bodybuilding");
  el("page-title").textContent =
    view === "setup" ? "Set up your exercise" : exercise.name;
}

function setView(view) {
  document.body.dataset.view = view;
  const locked = el("open").disabled;
  el("nav-setup").disabled = locked;
  el("nav-record").disabled = locked;
  el("nav-feedback").disabled = !clipUrl || locked;
  el("nav-log").disabled = locked;
  el("daily-log").hidden = view !== "log";
  el("log-message").textContent = "";
  for (const name of ["setup", "record", "feedback", "log"]) {
    const button = el("nav-" + name);
    if (name === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  el("setup-panel").hidden = view === "feedback";
  el("exercise-label").textContent =
    view === "record" ? "Current exercise" : "Exercise for next set";
  el("setup-title").textContent = locked
    ? "Set in progress"
    : "Camera position";
  el("next-set").hidden = view !== "feedback";
  el("record-badge").hidden = !locked;
  el("review-title").textContent =
    view === "feedback" ? activeExercise.name + " replay" : "Camera preview";
  updateHeading();
  if (view === "feedback") el("status").textContent = feedbackStatus;
  if (view === "log") {
    dailyLog.render();
    dailyLog.scheduleSync();
  }
}

function openSetup() {
  if (el("open").disabled) return;
  speaker.stop();
  if (stream || !clipUrl) reset();
  else {
    replay?.pause();
    video.pause();
  }
  setView("setup");
  el("status").textContent = "Open your camera or choose a recorded set.";
}
let activeExercise = exercises.squat;
selector.onchange = showSetup;
showSetup();
let generation = 0;
let replay;
let convertedUrl;
let session = new AbortController();

class ClipDecodeError extends Error {}

function convertClip(clip, signal, framesPerSecond) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker("/convert-worker.js");
    const cancel = () =>
      finish(null, new DOMException("Set replaced", "AbortError"));
    function finish(blob, error) {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve(blob);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = () =>
      finish(
        null,
        new Error(
          "Local video converter failed to start. Restart the app and retry.",
        ),
      );
    worker.onmessage = ({ data }) => {
      if (data.error)
        finish(
          null,
          new Error(
            "Could not convert the video. Try exporting the original as H.264 MP4.",
          ),
        );
      else if (data.images) finish(data.images);
      else finish(new Blob([data.bytes], { type: "video/webm" }));
    };
    worker.postMessage({ clip, framesPerSecond });
  });
}

function reset() {
  dailyLog.resetSet();
  el("log-reviewed").hidden = true;
  speaker.stop();
  currentCue = undefined;
  generation++;
  el("coaching").hidden = true;
  el("evidence").hidden = true;
  el("evidence-frames").replaceChildren();
  const preview = el("cue-frame");
  preview.hidden = true;
  preview.onclick = null;
  preview.replaceChildren();
  el("watch-cue").onclick = null;
  el("tracking").open = false;
  el("coaching-details").open = false;
  el("coaching-details").hidden = true;
  selector.disabled = false;
  video.onerror = null;
  replay?.dispose();
  replay = null;
  video.hidden = false;
  el("frame-controls").hidden = el("frame").hidden = true;
  session.abort();
  session = new AbortController();
  if (convertedUrl) URL.revokeObjectURL(convertedUrl);
  convertedUrl = null;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.pause();
  video.srcObject = null;
  video.removeAttribute("src");
  video.load();
  video.controls = false;
  if (clipUrl) URL.revokeObjectURL(clipUrl);
  clipUrl = null;
  samples = [];
  markers = [];
  selectedRep = undefined;
  el("rep-count").textContent = "Rep markers";
  feedbackStatus = "";
  el("phase-row").hidden = true;
  el("media-time").textContent = "";
  el("markers").replaceChildren();
  el("review").hidden =
    el("save").hidden =
    el("record").hidden =
    el("stop").hidden =
      true;
  el("camera").hidden = false;
  el("open").disabled = false;
  el("speed").textContent = "Half speed";
  el("placeholder").hidden = false;
  video.playbackRate = 1;
  setView("setup");
  draw();
}

async function camera() {
  reset();
  const id = generation;
  setView("record");
  status("Waiting for camera access…");
  try {
    const device = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (id !== generation) {
      device.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = device;
    video.srcObject = device;
    await video.play();
    if (id !== generation) return;
    el("placeholder").hidden = el("camera").hidden = true;
    el("record").hidden = false;
    status("Camera ready. Start the set when you’re in position.");
    return true;
  } catch (e) {
    if (id === generation) {
      reset();
      status("Camera unavailable. Open a video or retry. " + e.message);
      announce("camera-unavailable");
    }
  }
}

function record() {
  if (!stream?.active || el("record").hidden) return;
  const exerciseId = selector.value;
  try {
    const mimeType = ["video/webm;codecs=vp8", "video/webm"].find(
      (type) => MediaRecorder.isTypeSupported(type) && video.canPlayType(type),
    );
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    let finishCapture;
    const start = performance.now();
    recorder.onstop = async () => {
      const duration = performance.now() - start;
      const capture = finishCapture();
      try {
        let blob = new Blob(chunks, { type: recorder.mimeType });
        if (blob.type.includes("webm"))
          blob = await fixWebmDuration(blob, duration, { logger: false }).catch(
            () => blob,
          );
        await review(
          blob,
          exerciseId + "-set." + (blob.type.includes("mp4") ? "mp4" : "webm"),
          exerciseId,
          capture,
        );
      } catch (e) {
        reset();
        status("Recording could not be opened. " + e.message);
        announce("analysis-unavailable");
      }
    };
    recorder.start();
    finishCapture = captureFrames(video, sampleInterval(exercises[exerciseId]));
    selector.disabled = el("open").disabled = true;
    el("record").hidden = true;
    el("stop").hidden = false;
    setView("record");
    status("Recording set…");
    announce("recording");
  } catch (e) {
    status(
      "Recording unavailable. Try Chrome or Edge, or import a clip. " +
        e.message,
    );
    announce("recording-unavailable");
  }
}

function waitForMedia(target, event, action) {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const finish = (error) => {
      clearTimeout(timer);
      controller.abort();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(
      () => finish(new ClipDecodeError("Video timed out.")),
      15000,
    );
    target.addEventListener(event, () => finish(), {
      signal: controller.signal,
    });
    target.addEventListener(
      "error",
      () =>
        finish(new ClipDecodeError("The browser could not decode the video.")),
      { signal: controller.signal },
    );
    action();
  });
}

async function createTracker() {
  const files = await FilesetResolver.forVisionTasks("/wasm");
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/pose.task" },
    runningMode: "VIDEO",
    numPoses: 1,
  });
}

async function review(blob, name, exerciseId, capture) {
  reset();
  if (capture) announce("reviewing");
  activeExercise = exercises[exerciseId];
  const interval = sampleInterval(activeExercise);
  el("review-title").textContent = activeExercise.name + " replay";
  el("overlay-control").hidden = !activeExercise.landmarks;
  const id = generation;
  clipUrl = URL.createObjectURL(blob);
  setView("feedback");
  const signal = session.signal;
  el("save").hidden = false;
  el("save").href = clipUrl;
  el("save").download = name;
  try {
    if (capture?.frames.length) {
      await reviewFrames(capture, id, clipUrl);
      return;
    }
    try {
      await analyze(clipUrl);
    } catch (error) {
      if (id !== generation || !(error instanceof ClipDecodeError)) throw error;
      status("Converting the clip on this device...");
      // Coach's own recordings are usually WebM. Re-encoding to another
      // WebM still depends on the same browser decoder.
      if (
        !blob.type.includes("webm") &&
        !name.toLowerCase().endsWith(".webm")
      ) {
        const compatible = await convertClip(blob, signal);
        if (id !== generation) return;
        convertedUrl = URL.createObjectURL(compatible);
        try {
          await analyze(convertedUrl);
          return;
        } catch (convertedError) {
          if (id !== generation || !(convertedError instanceof ClipDecodeError))
            throw convertedError;
        }
      }
      status("Reading replay frames on this device...");
      const images = await convertClip(blob, signal, 1 / interval);
      if (id !== generation) return;
      const frames = images.map((image, index) => ({
        time: index * interval,
        image: URL.createObjectURL(image),
      }));
      signal.addEventListener(
        "abort",
        () => {
          for (const frame of frames) URL.revokeObjectURL(frame.image);
        },
        { once: true },
      );
      const first = new Image();
      first.src = frames[0].image;
      await first.decode();
      if (id !== generation) return;
      await reviewFrames(
        { frames, width: first.naturalWidth, height: first.naturalHeight },
        id,
      );
    }
  } catch (error) {
    if (id !== generation) return;
    status("Could not finish analysis. " + error.message);
    announce("analysis-unavailable");
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      el("summary").textContent = "Use the playhead to mark reps manually.";
    }
  } finally {
    if (id === generation) el("mark").disabled = false;
  }

  async function analyze(source) {
    const reader = document.createElement("video");
    reader.muted = reader.playsInline = true;
    reader.preload = "auto";
    let model;
    status("Opening clip…");
    try {
      await waitForMedia(video, "loadeddata", () => {
        video.src = source;
      });
      if (id !== generation) return;
      if (!video.videoWidth)
        throw new ClipDecodeError("No playable video track.");
      el("placeholder").hidden = true;
      video.controls = true;
      el("review").hidden = el("save").hidden = false;

      if (!activeExercise.landmarks) {
        if (!Number.isFinite(video.duration))
          throw new ClipDecodeError("Clip has no finite duration.");
        finishManualReview();
        return;
      }
      el("summary").textContent = "You can play the clip while analysis runs.";
      renderMarkers();
      el("mark").disabled = true;
      status("Loading pose model…");
      model = await createTracker();
      if (id !== generation) return;
      await waitForMedia(reader, "loadeddata", () => {
        reader.src = source;
      });
      if (!Number.isFinite(reader.duration))
        throw new ClipDecodeError("Clip has no finite duration.");
      const frames = [];
      for (let index = 0; index * interval < reader.duration; index++) {
        if (id !== generation) return;
        const time = index * interval;
        if (index)
          await waitForMedia(reader, "seeked", () => {
            reader.currentTime = time;
          });
        const result = model.detectForVideo(reader, time * 1000);
        frames.push({
          time,
          ...(activeExercise.measure ?? measureJoint)(
            result.landmarks[0],
            reader.videoWidth,
            reader.videoHeight,
            activeExercise,
          ),
        });
        if (index % 8 === 0)
          status(
            "Analyzing set · " +
              Math.floor((100 * time) / reader.duration) +
              "%",
          );
      }
      if (id !== generation) return;
      await finishAnalysis(frames, async (time) => {
        if (time !== reader.currentTime)
          await waitForMedia(reader, "seeked", () => {
            reader.currentTime = time;
          });
        return reader;
      });
    } finally {
      model?.close();
      reader.removeAttribute("src");
      reader.load();
    }
  }
}

function showCoaching() {
  const feedback = coachSet(activeExercise, samples, markers);
  const firstResult = el("coaching").hidden;
  currentCue = feedback.voiceClip ?? cueClip(feedback.headline);
  el("hear-cue").hidden = !currentCue;
  el("assessment").textContent = feedback.assessment ?? "";
  el("assessment").hidden = !feedback.assessment;
  el("coaching-title").textContent = feedback.headline;
  el("metric-label").textContent = feedback.metric?.label ?? "";
  el("metric-reading").hidden = !feedback.metric;
  el("metric-value").textContent = feedback.metric?.value ?? "";
  el("observation").textContent = feedback.observation;
  el("cue").textContent = feedback.cue;
  el("rack-cue").hidden = !feedback.frontRack;
  el("coaching-details").hidden = false;
  el("rack-cue").textContent = feedback.frontRack ?? "";
  const watch = el("watch-cue");
  watch.hidden = feedback.time === undefined;
  if (!watch.hidden) {
    watch.textContent =
      feedback.moment + " · " + feedback.time.toFixed(1) + " s";
    watch.onclick = () => {
      const rep = markers.find(
        (item) =>
          !item.manual &&
          item.start <= feedback.time &&
          item.end >= feedback.time,
      );
      if (rep) selectRep(rep);
      playFrom(Math.max(0, feedback.time - 0.25));
    };
  }
  el("coaching").hidden = false;
  el("log-reviewed").hidden = false;
  if (firstResult && currentCue && document.body.dataset.view === "feedback")
    announce(currentCue);
  status(
    activeExercise.landmarks ? "Set feedback ready." : "Manual set ready.",
  );
  return feedback;
}

function finishManualReview() {
  renderMarkers();
  showCoaching();
}

async function finishAnalysis(frames, getSource) {
  samples = frames;
  markers = (activeExercise.count ?? countReps)(samples, activeExercise);
  const unit = activeExercise === exercises["running-jump"] ? "jump" : "rep";
  const count = `${markers.length} complete ${unit}${markers.length === 1 ? "" : "s"}`;
  el("rep-count").textContent = count;
  const missed = samples.filter((sample) => !sample.limb).length;
  const tempos = markers
    .filter((rep) => rep.bottom !== undefined || rep.top !== undefined)
    .map(loweringDuration)
    .sort((a, b) => a - b);
  const mid = Math.floor(tempos.length / 2);
  const median =
    tempos.length % 2 ? tempos[mid] : (tempos[mid - 1] + tempos[mid]) / 2;
  el("summary").textContent =
    count +
    "." +
    (tempos.length ? " Median descent " + median.toFixed(1) + " s." : "") +
    (missed
      ? " " +
        activeExercise.limb +
        " unclear in " +
        Math.round((missed / frames.length) * 100) +
        "% of samples."
      : "");
  if (activeExercise === exercises["power-clean"]) {
    el("summary").textContent +=
      " Counts a low start, pull, shoulder catch and standing finish. Use the playhead to mark a missed rep.";
  }
  if (!markers.length || missed) {
    let minimum = Infinity,
      maximum = -Infinity;
    const missing = new Map();
    for (const { limb, reason } of samples) {
      if (limb && Number.isFinite(limb.angle)) {
        minimum = Math.min(minimum, limb.angle);
        maximum = Math.max(maximum, limb.angle);
      } else if (reason) missing.set(reason, (missing.get(reason) ?? 0) + 1);
    }
    if (maximum >= 0) {
      el("summary").textContent +=
        " Observed " +
        activeExercise.joint +
        " angle " +
        minimum.toFixed(1) +
        "–" +
        maximum.toFixed(1) +
        "°. Counting sequence: ≥" +
        activeExercise.extended +
        "°, ≤" +
        activeExercise.bent +
        (activeExercise.bentAtKneeHeight
          ? `° (or ≤${activeExercise.bentAtKneeHeight}° with the wrist at knee height), then ≥`
          : "°, then ≥") +
        activeExercise.extended +
        "°.";
    }
    if (missing.size) {
      const issues = [...missing]
        .sort((a, b) => b[1] - a[1])
        .map(([reason, count]) => reason + " (" + count + " samples)");
      el("summary").textContent +=
        " Tracking issues: " + issues.join(", ") + ".";
    }
  }
  renderMarkers();
  draw();
  const feedback = showCoaching();
  await showEvidence({
    moments: feedback.evidence,
    cueMoment: feedback.evidence?.find(
      m => m.time === (feedback.frameTime ?? feedback.time) &&
        (!feedback.framePhase || m.phase === feedback.framePhase),
    ),
    samples,
    markers,
    joint: activeExercise.joint ?? "knee",
    getSource,
    signal: session.signal,
    jump(moment) {
      if (moment.rep) selectRep(moment.rep);
      if (replay) {
        replay.pause();
        replay.seek(moment.time);
      } else {
        video.pause();
        video.currentTime = moment.time;
      }
      el("stage").scrollIntoView({ block: "center" });
    },
  });
}

async function reviewFrames(capture, id, source) {
  el("review").hidden = false;
  el("placeholder").hidden = true;
  el("mark").disabled = true;
  el("summary").textContent = "Analyzing captured frames.";
  renderMarkers();
  function useFrames() {
    if (id !== generation || replay) return;
    video.hidden = true;
    video.pause();
    el("frame").hidden = el("frame-controls").hidden = false;
    canvas.width = capture.width;
    canvas.height = capture.height;
    replay = framePlayer(
      capture.frames,
      el("frame"),
      el("frame-seek"),
      el("frame-play"),
      draw,
    );
    replay.setRate(video.playbackRate);
    draw();
  }
  // Preserve the native recording's frame rate for manual review when possible.
  if (!activeExercise.landmarks) {
    if (source) {
      video.controls = true;
      video.onerror = useFrames;
      try {
        await waitForMedia(video, "loadeddata", () => {
          video.src = source;
        });
        if (!Number.isFinite(video.duration)) useFrames();
      } catch {
        useFrames();
      }
    } else useFrames();
    if (generation === id) finishManualReview();
    return;
  }
  if (source) {
    video.onerror = useFrames;
    video.controls = true;
    video.src = source;
  } else useFrames();
  status("Analyzing captured frames...");
  const model = await createTracker();
  try {
    const image = new Image();
    const frames = [];
    for (const frame of capture.frames) {
      if (id !== generation) return;
      image.src = frame.image;
      await image.decode();
      if (id !== generation) return;
      const result = model.detectForVideo(image, frame.time * 1000);
      frames.push({
        time: frame.time,
        ...(activeExercise.measure ?? measureJoint)(
          result.landmarks[0],
          capture.width,
          capture.height,
          activeExercise,
        ),
      });
    }
    await finishAnalysis(frames, async (time) => {
      image.src = capture.frames[frameAt(capture.frames, time)].image;
      await image.decode();
      return image;
    });
    if (id !== generation) return;
    if (
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      !Number.isFinite(video.duration)
    )
      useFrames();
  } finally {
    model.close();
  }
}

function playFrom(time) {
  if (replay) {
    replay.seek(time);
    replay.play();
  } else {
    video.currentTime = time;
    video.play().catch(() => {});
  }
}

function selectRep(rep) {
  selectedRep = rep;
  const index = markers.indexOf(rep);
  Array.from(el("markers").children).forEach((button, i) =>
    button.setAttribute("aria-pressed", String(i === index)),
  );
  el("phase-row").hidden = !rep || rep.manual;
  el("phases").replaceChildren();
  if (!rep || rep.manual) return;
  const jump = rep.takeoff !== undefined;
  el("phase-title").textContent = jump
    ? "Jump " + (index + 1) + " · Approach and flight"
    : "Rep " + (index + 1) + " · Lift phases";
  const phases = activeExercise.replayPhases
    ? activeExercise.replayPhases(rep).map((m) => [m.phase, m.time])
    : rep.catchTime !== undefined
      ? [
          ["Pull", rep.start],
          ["Catch", rep.catchTime],
          ["Stand", rep.end],
        ]
      : [
          [activeExercise.phases?.[0] ?? "Start", rep.start],
          [activeExercise.phases?.[1] ?? "Bottom", rep.top ?? rep.bottom],
          [activeExercise.phases?.[2] ?? "Finish", rep.end],
        ];
  for (const [name, time] of phases) {
    const button = document.createElement("button");
    const stamp = document.createElement("small");
    stamp.textContent = time.toFixed(1) + " s";
    button.append(name, stamp);
    button.onclick = () => playFrom(time);
    el("phases").append(button);
  }
}

function renderMarkers() {
  if (!activeExercise.landmarks) {
    el("summary").textContent = markers.length
      ? markers.length +
        (markers.length === 1 ? " rep marked." : " reps marked.")
      : "Manual review. Move to the start of a rep and select Mark rep at playhead.";
  }
  el("markers").replaceChildren(
    ...markers.map((rep, index) => {
      const button = document.createElement("button");
      button.textContent =
        (activeExercise === exercises["running-jump"] ? "Jump " : "Rep ") +
        (index + 1);
      button.title = rep.manual
        ? "Manual marker"
        : rep.takeoff !== undefined
          ? "Takeoff at " + rep.takeoff.toFixed(2) + " s"
          : rep.catchTime !== undefined
            ? "Catch at " + rep.catchTime.toFixed(2) + " s"
            : "Descent " + loweringDuration(rep).toFixed(1) + " s";
      button.onclick = () => {
        selectRep(rep);
        playFrom(rep.start);
      };
      return button;
    }),
  );
  el("no-markers").hidden = markers.length > 0;
  selectRep(markers.includes(selectedRep) ? selectedRep : markers[0]);
}

function draw() {
  const ctx = canvas.getContext("2d");
  const duration = replay?.duration ?? video.duration;
  if (clipUrl && Number.isFinite(duration)) {
    const clock =
      (replay?.time ?? video.currentTime).toFixed(1) +
      " / " +
      duration.toFixed(1) +
      " s";
    if (el("media-time").textContent !== clock)
      el("media-time").textContent = clock;
  }
  if (
    !replay &&
    video.videoWidth &&
    (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight)
  ) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!samples.length || !el("pose").checked) return;
  const sample = samples[frameAt(samples, replay?.time ?? video.currentTime)];
  if (!sample?.limb) {
    ctx.fillStyle = "#fff";
    ctx.font = Math.max(16, canvas.height / 25) + "px sans-serif";
    const message = sample?.reason ?? activeExercise.limb + " unclear";
    const baseline = canvas.height / 12;
    const height = Math.max(16, canvas.height / 25);
    ctx.fillStyle = "#101716";
    ctx.fillRect(
      8,
      baseline - height,
      ctx.measureText(message).width + 14,
      height + 7,
    );
    ctx.fillStyle = "#fff";
    ctx.fillText(message, 15, baseline);
    return;
  }
  ctx.beginPath();
  sample.limb.points.forEach(([x, y], i) => {
    if (i) ctx.lineTo(x * canvas.width, y * canvas.height);
    else ctx.moveTo(x * canvas.width, y * canvas.height);
  });
  for (const arm of sample.arms ?? []) {
    if (!arm) continue;
    ctx.moveTo(arm.shoulder[0] * canvas.width, arm.shoulder[1] * canvas.height);
    ctx.lineTo(arm.wrist[0] * canvas.width, arm.wrist[1] * canvas.height);
  }
  ctx.strokeStyle = "#b2ff8f";
  ctx.lineWidth = Math.max(3, canvas.width / 180);
  ctx.stroke();
}

el("next-set").onclick = el("nav-setup").onclick = openSetup;
el("nav-record").onclick = () => {
  if (document.body.dataset.view !== "record") camera();
};
el("nav-feedback").onclick = () => setView("feedback");
el("nav-log").onclick = () => {
  if (document.body.dataset.view === "record") reset();
  speaker.stop();
  replay?.pause();
  video.pause();
  setView("log");
};
el("log-reviewed").onclick = () => {
  dailyLog.reviewSet(
    activeExercise.name,
    markers.length,
    el("coaching-title").textContent,
  );
};
el("camera").onclick = camera;
el("hear-cue").onclick = () => {
  if (speaker.current === currentCue) speaker.stop();
  else if (currentCue) speaker.play(currentCue);
};
el("record").onclick = record;
el("stop").onclick = () => {
  el("stop").hidden = true;
  el("record-badge").hidden = true;
  status("Preparing replay…");
  recorder.stop();
};
el("open").onclick = () => el("file").click();
el("file").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file) review(file, file.name, selector.value);
};
el("mark").onclick = () => {
  markers.push({ start: replay?.time ?? video.currentTime, manual: true });
  markers.sort((a, b) => a.start - b.start);
  renderMarkers();
  if (samples.length && !el("coaching").hidden) {
    showCoaching();
    updateEvidenceLabels(el("evidence-frames"), markers);
  }
};
el("speed").onclick = () => {
  video.playbackRate = video.playbackRate === 1 ? 0.5 : 1;
  replay?.setRate(video.playbackRate);
  el("speed").textContent =
    video.playbackRate === 1 ? "Half speed" : "Normal speed";
};
el("pose").onchange = draw;
video.addEventListener("seeked", draw);
video.addEventListener("timeupdate", draw);
if (video.requestVideoFrameCallback) {
  const frame = () => {
    draw();
    video.requestVideoFrameCallback(frame);
  };
  video.requestVideoFrameCallback(frame);
}

let openingForVoice = false;
setupVoice(
  el("voice"),
  el("voice-status"),
  async (command) => {
    if (el("entry-dialog").open) return;
    if (command.action === "log-meal" || command.action === "log-set") {
      const reviewed = el("log-reviewed").hidden
        ? null
        : {
            name: activeExercise.name,
            reps: markers.length,
            cue: el("coaching-title").textContent,
          };
      try {
        const entry = dailyLog.saveSpoken(command, reviewed);
        if (!entry) {
          el("voice-status").textContent =
            "Finish reviewing a set, or name the exercise and rep count.";
          announce("log-no-set");
          return;
        }
        const details =
          entry.kind === "meal"
            ? Object.entries(command.values).map(
                ([key, value]) =>
                  value + (key === "kcal" ? " kcal" : " g " + key),
              )
            : [
                entry.reps + (entry.reps === 1 ? " rep" : " reps"),
                entry.load != null && entry.load + " " + entry.unit,
              ].filter(Boolean);
        el("log-message").textContent =
          entry.name + " logged · " + details.join(" · ");
        announce(receiptAudio(entry));
      } catch {
        el("voice-status").textContent =
          "Could not save the entry. Check your log and browser storage.";
        announce("log-error");
      }
    } else if (command.action === "start") {
      if (openingForVoice || el("open").disabled) return;
      if (command.exercise) {
        selector.value = command.exercise;
        showSetup();
      }
      openingForVoice = true;
      try {
        if (!el("record").hidden || (await camera())) record();
      } finally {
        openingForVoice = false;
      }
    } else if (command.action === "end" && !el("stop").hidden) {
      el("stop").click();
    } else if (command.action === "replay" && !el("review").hidden) {
      setView("feedback");
      const marker = el("markers").children[command.number - 1];
      if (marker) {
        marker.click();
        announce("replay");
      } else {
        el("voice-status").textContent =
          "Rep " + command.number + " is unavailable in this set.";
        announce("rep-unavailable");
      }
    } else if (command.action === "repeat-cue") {
      announce(
        document.body.dataset.view === "feedback" && currentCue
          ? currentCue
          : "cue-unavailable",
      );
    }
  },
  speaker,
);
if (new URLSearchParams(location.search).get("view") === "log") el("nav-log").click();
