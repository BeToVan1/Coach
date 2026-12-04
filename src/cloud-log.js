export const entryPrefix = "coach:log:v1:";
const keySlot = "coach:cloud:key";
const baseSlot = "coach:cloud:baseline:v1";
const hosted = "https://bevan-coach.vercel.app";
const api =
  (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    ? hosted
    : location.origin) + "/api/log";
const el = (id) => document.getElementById(id);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function localEntries() {
  return Object.fromEntries(
    Object.keys(localStorage)
      .filter((k) => k.startsWith(entryPrefix))
      .map((k) => [
        k.slice(entryPrefix.length),
        JSON.parse(localStorage.getItem(k)),
      ]),
  );
}

export function setupCloudLog(render) {
  const form = el("cloud-connect");
  const status = el("cloud-status");
  const conflict = el("cloud-conflict");
  let timer,
    busy = false,
    queued = false,
    conflictIds = [],
    lastRemote = {};
  function controls() {
    const connected = Boolean(localStorage.getItem(keySlot));
    form.hidden = connected;
    el("cloud-actions").hidden = !connected;
    conflict.hidden = !connected || !conflictIds.length;
    if (!connected) status.textContent = "Saved on this device.";
  }
  function schedule() {
    if (!localStorage.getItem(keySlot)) return;
    if (busy) {
      queued = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => sync(), 250);
  }
  async function exchange(token, changes) {
    const res = await fetch(api, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ changes }),
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 401)
      throw new Error("Access key was rejected. Enter your Coach key again.");
    if (!res.ok)
      throw new Error(
        res.status === 400
          ? "One of the entries could not be synced. Your local log is still available."
          : "Cloud log unavailable. Your entries are saved on this device.",
      );
    return res.json();
  }
  async function sync(newKey) {
    if (busy) {
      queued = true;
      return;
    }
    const token = newKey || localStorage.getItem(keySlot);
    if (!token) return controls();
    busy = true;
    form.querySelector("button").disabled = true;
    status.textContent = "Syncing…";
    async function reconcile() {
      const previousKey = localStorage.getItem(keySlot);
      if (!newKey && token !== previousKey) return;
      const before = localEntries();
      const base = JSON.parse(localStorage.getItem(baseSlot) || "{}");
      const ids = new Set([...Object.keys(before), ...Object.keys(base)]);
      const changes = [...ids]
        .filter((id) => !same(base[id]?.entry, before[id]))
        .map((id) => ({
          id,
          version: base[id]?.version ?? 0,
          entry: before[id] ?? null,
        }));
      let records;
      const conflicts = [];
      for (let i = 0; i < Math.max(1, changes.length); i += 200) {
        const result = await exchange(token, changes.slice(i, i + 200));
        records = result.records;
        conflicts.push(...result.conflicts);
      }
      if (previousKey !== localStorage.getItem(keySlot)) return;
      // A local set or meal may have been edited while the network request ran.
      const current = localEntries();
      for (const [id, record] of Object.entries(records)) {
        if (conflicts.includes(id)) continue;
        if (same(current[id], before[id])) {
          const raw = record.entry && JSON.stringify(record.entry);
          if (raw && !same(current[id], record.entry))
            localStorage.setItem(entryPrefix + id, raw);
          if (!raw && current[id]) localStorage.removeItem(entryPrefix + id);
        } else queued = true;
        base[id] = record;
      }
      localStorage.setItem(baseSlot, JSON.stringify(base));
      if (newKey) {
        localStorage.setItem(keySlot, token);
        form.reset();
      }
      lastRemote = records;
      conflictIds = conflicts;
      controls();
      if (conflicts.length) {
        const id = conflicts[0];
        const describe = (e) =>
          !e
            ? "Deleted"
            : e.kind === "set"
              ? [
                  e.name,
                  e.day,
                  e.reps + " reps",
                  e.load != null && e.load + " " + e.unit,
                  e.cue,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : [
                  e.name,
                  e.day,
                  ...["kcal", "protein", "carbs", "fat"]
                    .filter((k) => e[k] != null)
                    .map((k) => e[k] + " " + (k === "kcal" ? k : "g " + k)),
                ].join(" · ");
        el("cloud-local-version").textContent =
          "This device: " + describe(current[id]);
        el("cloud-other-version").textContent =
          "Online: " + describe(records[id]?.entry);
        status.textContent =
          "An entry changed on two devices. Choose the version to keep.";
        el("cloud-panel").open = true;
      } else
        status.textContent =
          "Synced · " +
          new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          });
      render();
    }
    try {
      if (navigator.locks)
        await navigator.locks.request("coach-cloud-sync", reconcile);
      else await reconcile();
    } catch (e) {
      status.textContent =
        e instanceof TypeError || e.name === "TimeoutError"
          ? "Could not reach the cloud. Your entries are saved on this device."
          : e.message;
    } finally {
      busy = false;
      form.querySelector("button").disabled = false;
      if (queued) {
        queued = false;
        schedule();
      }
    }
  }
  function resolve(useRemote) {
    if (busy || !conflictIds.length) return;
    const id = conflictIds[0],
      record = lastRemote[id];
    const base = JSON.parse(localStorage.getItem(baseSlot) || "{}");
    base[id] = record;
    if (useRemote) {
      if (record.entry)
        localStorage.setItem(entryPrefix + id, JSON.stringify(record.entry));
      else localStorage.removeItem(entryPrefix + id);
    }
    localStorage.setItem(baseSlot, JSON.stringify(base));
    conflict.hidden = true;
    render();
    sync();
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    sync(form.elements.key.value.trim());
  };
  el("cloud-refresh").onclick = () => sync();
  el("cloud-disconnect").onclick = () => {
    localStorage.removeItem(keySlot);
    clearTimeout(timer);
    conflictIds = [];
    controls();
  };
  el("cloud-use-local").onclick = () => resolve(false);
  el("cloud-use-online").onclick = () => resolve(true);
  window.addEventListener("online", schedule);
  window.addEventListener("focus", schedule);
  window.addEventListener("storage", ({ key }) => {
    if (key === null || key === keySlot) {
      controls();
      schedule();
    }
    if (key?.startsWith(entryPrefix)) schedule();
  });
  setInterval(() => {
    if (!document.hidden && document.body.dataset.view === "log") schedule();
  }, 60000);
  controls();
  schedule();
  return schedule;
}
