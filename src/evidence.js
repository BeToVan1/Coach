// Draw in source-image coordinates so the guides follow portrait and landscape clips.
function annotatedStill(source, sample, joint) {
  const points = sample?.limb?.points?.slice(-3);
  const angle = sample?.kneeAngle ?? sample?.limb?.angle;
  if (points?.length !== 3 || !Number.isFinite(angle)) return;

  const width = source.videoWidth || source.naturalWidth;
  const height = source.videoHeight || source.naturalHeight;
  const scale = Math.min(1, 900 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const [first, pivot, last] = points.map(([x, y]) => [
    x * canvas.width,
    y * canvas.height,
  ]);
  const unit = Math.max(canvas.width, canvas.height) / 520;
  const label = `${Math.round(angle)}°`;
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
    `Estimated ${joint} angle ${label}, marked on the recorded frame`,
  );
  return canvas;
}

function labelFrame(item, markers) {
  const number =
    markers.findIndex(
      (rep) => !rep.manual && String(rep.start) === item.dataset.start,
    ) + 1;
  const title = (number ? `Rep ${number} · ` : "") + item.dataset.phase;
  item.querySelector("strong").textContent = title;
  const seek = item.querySelector("button");
  seek.setAttribute("aria-label", `${title}, ${seek.textContent}`);
}

export function updateEvidenceLabels(list, markers) {
  for (const item of list.children) labelFrame(item, markers);
}

export async function showEvidence({
  moments,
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
    const angle = sample?.kneeAngle ?? sample?.limb?.angle;
    const detail = document.createElement("span");
    detail.textContent = [
      Number.isFinite(angle)
        ? `Estimated ${joint} angle ${Math.round(angle)}°`
        : "",
      moment.detail,
    ]
      .filter(Boolean)
      .join(" · ");
    const seek = document.createElement("button");
    seek.className = "outline";
    seek.textContent = `View at ${moment.time.toFixed(2)} s`;
    seek.onclick = () => jump(moment);
    caption.append(title, detail, seek);
    item.append(caption);
    labelFrame(item, markers);
    list.append(item);
    try {
      const source = await getSource(moment.time);
      if (signal.aborted) return;
      const still = annotatedStill(source, sample, joint);
      if (still) item.prepend(still);
    } catch {
      // The timestamp link remains usable if the browser cannot extract a still.
    }
  }
}
