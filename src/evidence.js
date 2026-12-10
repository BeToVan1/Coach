// Draw in source-image coordinates so the guides follow portrait and landscape clips.
function annotatedStill(source, points, angle, joint, markWrist, hip) {
  if (points?.length !== 3 || !Number.isFinite(angle)) return;

  const width = source.videoWidth || source.naturalWidth;
  const height = source.videoHeight || source.naturalHeight;
  let leftEdge = 0,
    topEdge = 0,
    cropWidth = width,
    cropHeight = height;
  if (markWrist && hip) {
    const shoulder = points[2];
    const torso = Math.hypot(
      (hip[0] - shoulder[0]) * width,
      (hip[1] - shoulder[1]) * height,
    );
    const xs = points.map((p) => p[0] * width),
      ys = points.map((p) => p[1] * height);
    const pad = Math.max(0.55 * torso, 12);
    const size =
      Math.max(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...ys) - Math.min(...ys),
      ) +
      2 * pad;
    cropWidth = Math.min(width, size);
    cropHeight = Math.min(height, size);
    leftEdge = Math.max(
      0,
      Math.min(
        width - cropWidth,
        (Math.min(...xs) + Math.max(...xs) - cropWidth) / 2,
      ),
    );
    topEdge = Math.max(
      0,
      Math.min(
        height - cropHeight,
        (Math.min(...ys) + Math.max(...ys) - cropHeight) / 2,
      ),
    );
  }
  const scale = Math.min(1, 900 / Math.max(cropWidth, cropHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cropWidth * scale));
  canvas.height = Math.max(1, Math.round(cropHeight * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(
    source,
    leftEdge,
    topEdge,
    cropWidth,
    cropHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const [first, pivot, last] = points.map(([x, y]) => [
    ((x * width - leftEdge) * canvas.width) / cropWidth,
    ((y * height - topEdge) * canvas.height) / cropHeight,
  ]);
  const unit = Math.max(canvas.width, canvas.height) / 520;
  const label = `${Math.round(angle)}°${joint === "elbow" ? " elbow" : ""}`;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(...first);
  ctx.lineTo(...pivot);
  ctx.lineTo(...last);
  ctx.strokeStyle = "#10223c";
  ctx.lineWidth = 5 * unit;
  ctx.stroke();
  ctx.strokeStyle = "#73f3dd";
  ctx.lineWidth = 2.6 * unit;
  ctx.stroke();

  const direction = ([x, y]) => Math.atan2(y - pivot[1], x - pivot[0]);
  const from = direction(first),
    to = direction(last);
  const radius = Math.min(
    16 * unit,
    ...[first, last].map(
      ([x, y]) => Math.hypot(x - pivot[0], y - pivot[1]) * 0.45,
    ),
  );
  ctx.beginPath();
  ctx.arc(...pivot, radius, from, to, Math.sin(to - from) < 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(...pivot, 3.4 * unit, 0, 2 * Math.PI);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  if (markWrist) {
    // Shoulder-height reference for the wrist ring and the elbow pivot.
    ctx.save();
    ctx.setLineDash([5 * unit, 4 * unit]);
    ctx.lineWidth = 1.6 * unit;
    ctx.strokeStyle = "#ffe19a";
    ctx.beginPath();
    ctx.moveTo(0, last[1]);
    ctx.lineTo(canvas.width, last[1]);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(...first, 5 * unit, 0, 2 * Math.PI);
    ctx.strokeStyle = "#10223c";
    ctx.lineWidth = 4 * unit;
    ctx.stroke();
    ctx.strokeStyle = "#ffcf5a";
    ctx.lineWidth = 2 * unit;
    ctx.stroke();
  }

  ctx.font = `bold ${18 * unit}px system-ui`;
  const boxW = ctx.measureText(label).width + 12 * unit;
  const boxH = 25 * unit;
  const left = Math.max(0, Math.min(canvas.width - boxW, pivot[0] + 10 * unit));
  const top = Math.max(0, Math.min(canvas.height - boxH, pivot[1] - boxH));
  ctx.fillStyle = "#142642";
  ctx.fillRect(left, top, boxW, boxH);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(label, left + 6 * unit, top + boxH / 2);
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    `Estimated ${joint} angle ${label}, marked on the recorded frame${markWrist ? ", with a ring around the wrist" : ""}`,
  );
  return canvas;
}

function guideStill(source, guide, phase) {
  const w = source.videoWidth || source.naturalWidth,
    h = source.videoHeight || source.naturalHeight;
  const scale = Math.min(1, 900 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const points = guide.map(([x, y]) => [x * canvas.width, y * canvas.height]);
  ctx.beginPath();
  if (points.length === 2) {
    ctx.moveTo(...points[0]);
    ctx.lineTo(...points[1]);
  }
  const [x, y] = points.at(-1);
  const radius = Math.max(5, canvas.height / 45);
  ctx.moveTo(x + radius, y);
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#10223c";
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#73f3dd";
  ctx.stroke();
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    phase +
      (points.length === 2 ? ", tracked wrist and shoulder" : ", marked foot"),
  );
  return canvas;
}

function labelFrame(item, markers) {
  const number =
    markers.findIndex(
      (rep) => !rep.manual && String(rep.start) === item.dataset.start,
    ) + 1;
  const unit = markers[number - 1]?.takeoff !== undefined ? "Jump" : "Rep";
  const title = (number ? `${unit} ${number} · ` : "") + item.dataset.phase;
  item.querySelector("strong").textContent = title;
  const seek = item.querySelector("button");
  seek.setAttribute("aria-label", `${title}, ${seek.textContent}`);
}

export function updateEvidenceLabels(list, markers) {
  for (const item of list.children) labelFrame(item, markers);
}

export async function showEvidence({
  moments,
  cueMoment,
  samples,
  markers,
  joint,
  getSource,
  signal,
  jump,
}) {
  const panel = document.getElementById("evidence");
  const list = document.getElementById("evidence-frames");
  list.replaceChildren();
  panel.hidden = !moments?.length;
  for (const moment of moments ?? []) {
    if (signal.aborted) return;
    const sample = samples.find((frame) => frame.time === moment.time);
    const item = document.createElement("figure");
    const caption = document.createElement("figcaption");
    const title = document.createElement("strong");
    item.dataset.phase = moment.phase;
    if (moment.rep) item.dataset.start = String(moment.rep.start);
    const elbow = moment.joint === "elbow";
    const markWrist = elbow && moment.phase === "Front rack";
    const frameJoint = moment.joint ?? joint;
    const points = elbow
      ? sample?.limb?.points?.slice(0, 3)
      : sample?.limb?.points?.slice(-3);
    const angle = elbow
      ? sample?.arm?.angle
      : (sample?.kneeAngle ?? sample?.limb?.angle);
    const detail = document.createElement("span");
    detail.textContent = [
      !moment.guide && Number.isFinite(angle)
        ? `Estimated ${frameJoint} angle ${Math.round(angle)}°`
        : "",
      moment.detail,
    ]
      .filter(Boolean)
      .join(" · ");
    const seek = document.createElement("button");
    seek.className = "outline";
    seek.textContent = `View at ${moment.time.toFixed(2)} s`;
    seek.onclick = () => jump(moment);
    caption.append(title);
    if (moment.takeaway) {
      const takeaway = document.createElement("b");
      takeaway.textContent = moment.takeaway;
      const cue = document.createElement("p");
      cue.textContent = moment.cue;
      const measurements = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Measurement and markings";
      measurements.append(summary, detail);
      caption.append(takeaway, cue, seek, measurements);
    } else {
      caption.append(detail, seek);
    }
    item.append(caption);
    labelFrame(item, markers);
    list.append(item);
    try {
      const source = await getSource(moment.time);
      if (signal.aborted) return;
      const still = moment.guide
        ? guideStill(source, moment.guide, moment.phase)
        : annotatedStill(
            source,
            points,
            angle,
            frameJoint,
            markWrist,
            sample?.limb?.points?.[3],
          );
      if (still) item.prepend(still);
      if (moment === cueMoment) {
        const preview = document.getElementById("cue-frame");
        const image = document.createElement("canvas");
        const width = still?.width || source.videoWidth || source.naturalWidth;
        const height = still?.height || source.videoHeight || source.naturalHeight;
        const scale = Math.min(1, 320 / Math.max(width, height));
        image.width = Math.max(1, Math.round(width * scale));
        image.height = Math.max(1, Math.round(height * scale));
        image.getContext("2d").drawImage(still ?? source, 0, 0, image.width, image.height);
        const label = moment.phase + " · " + moment.time.toFixed(2) + " s";
        preview.replaceChildren(image, label);
        preview.setAttribute("aria-label", "Pause replay at " + label);
        preview.onclick = () => jump(moment);
        preview.hidden = false;
      }
    } catch {
      // The timestamp link remains usable if the browser cannot extract a still.
    }
  }
}
