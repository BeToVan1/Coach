const el = (id) => document.getElementById(id);

export function setupMealPhoto(apply) {
  const panel = el("food-estimator"),
    file = el("food-file"),
    preview = el("food-preview");
  const query = el("food-query"),
    match = el("food-match"),
    grams = el("food-grams");
  const choices = el("food-choices"),
    status = el("food-status"),
    portion = el("food-portion");
  const button = el("apply-food");
  const camera = el("food-camera"),
    live = el("food-live"),
    snap = el("food-snap");
  let catalog,
    rows = [],
    url,
    revision = 0;
  const selectedFood = () => rows.find((row) => String(row[1]) === match.value);
  let cameraRequest = 0;
  function stopCamera() {
    cameraRequest++;
    live.srcObject?.getTracks().forEach((track) => track.stop());
    live.srcObject = null;
    live.hidden = snap.hidden = true;
    camera.textContent = "Open food camera";
    camera.disabled = false;
  }

  function updatePortion(resetWeight) {
    const row = selectedFood();
    grams.disabled = !row;
    if (resetWeight) grams.value = row ? row[7] : "";
    const estimate = catalog?.portionEstimate(row, Number(grams.value));
    button.disabled = !estimate;
    portion.textContent = row
      ? "Reference serving: " +
        row[6] +
        " (" +
        row[7] +
        " g)." +
        (estimate
          ? " Your portion: about " + estimate.kcal + " kcal."
          : " Enter a portion up to 10,000 g.")
      : "";
  }
  function search() {
    rows = catalog?.findFoods(query.value) || [];
    match.replaceChildren(
      new Option(
        rows.length
          ? "Choose the closest preparation"
          : query.value
            ? "No match — try a main ingredient"
            : "Search or choose a dish",
        "",
      ),
      ...rows.map(
        (row) =>
          new Option(row[0].replace(/\bNFS\b/g, "unspecified type"), row[1]),
      ),
    );
    if (rows.length === 1) match.value = rows[0][1];
    match.disabled = !rows.length;
    updatePortion(true);
  }
  function reset() {
    revision++;
    stopCamera();
    if (url) URL.revokeObjectURL(url);
    url = null;
    preview.removeAttribute("src");
    preview.hidden = true;
    panel.open = false;
    file.value = query.value = status.textContent = "";
    choices.replaceChildren();
    search();
  }
  panel.ontoggle = async () => {
    if (!panel.open) stopCamera();
    if (panel.open && !catalog) {
      try {
        catalog = await import("./food-estimate.js");
        search();
      } catch {
        status.textContent =
          "Could not load food references. Reopen to retry or enter the meal below.";
      }
    }
  };
  query.oninput = search;
  match.onchange = () => updatePortion(true);
  grams.oninput = () => updatePortion(false);
  camera.onclick = async () => {
    if (live.srcObject) {
      stopCamera();
      return;
    }
    const request = ++cameraRequest;
    camera.disabled = true;
    try {
      const active = el("video")
        .srcObject?.getVideoTracks()
        .find((track) => track.readyState === "live");
      const stream = active
        ? new MediaStream([active.clone()])
        : await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: "environment" } },
          });
      if (request !== cameraRequest) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      live.srcObject = stream;
      live.hidden = false;
      await live.play();
      if (request !== cameraRequest) return;
      snap.hidden = false;
      camera.textContent = "Close food camera";
      camera.disabled = false;
    } catch {
      if (request !== cameraRequest) return;
      stopCamera();
      status.textContent =
        "Camera unavailable. Choose a saved photo or search below.";
    }
  };
  snap.onclick = () => {
    if (!live.videoWidth) return;
    const frame = document.createElement("canvas");
    frame.width = live.videoWidth;
    frame.height = live.videoHeight;
    frame.getContext("2d").drawImage(live, 0, 0);
    stopCamera();
    const current = ++revision;
    frame.toBlob(
      (blob) => {
        if (current === revision && blob) {
          file.value = "";
          recognize(blob);
        }
      },
      "image/jpeg",
      0.9,
    );
  };
  file.onchange = () => {
    stopCamera();
    recognize(file.files[0]);
  };
  async function recognize(photo) {
    const current = ++revision;
    if (url) URL.revokeObjectURL(url);
    preview.removeAttribute("src");
    preview.hidden = true;
    choices.replaceChildren();
    query.value = "";
    search();
    if (!photo) {
      status.textContent = "";
      return;
    }
    if (photo.size > 20 * 1024 * 1024) {
      status.textContent = "Choose a photo smaller than 20 MB.";
      return;
    }
    url = URL.createObjectURL(photo);
    preview.src = url;
    status.textContent = "Reading photo…";
    try {
      await preview.decode();
      if (current !== revision) return;
      preview.hidden = false;
      status.textContent = "Recognizing the dish on this device…";
      catalog = await import("./food-estimate.js");
      if (current !== revision) return;
      const names = await catalog.classifyFood(preview);
      if (current !== revision) return;
      status.textContent = names.length
        ? "Check the suggested dish and portion."
        : "No clear dish. Search for the food below.";
      for (const name of names) {
        const choice = document.createElement("button");
        choice.type = "button";
        choice.textContent = name;
        choice.onclick = () => {
          query.value = name;
          search();
        };
        choices.append(choice);
      }
      if (names.length && !query.value) {
        query.value = names[0];
        search();
      }
    } catch {
      if (current === revision)
        status.textContent = preview.hidden
          ? "Could not read this photo. Try JPEG or PNG, or search below."
          : "Recognition is unavailable. Search for a reference food below.";
    }
  }
  button.onclick = () => {
    const estimate = catalog?.portionEstimate(
      selectedFood(),
      Number(grams.value),
    );
    if (estimate) {
      apply(estimate);
      reset();
    }
  };
  return reset;
}
