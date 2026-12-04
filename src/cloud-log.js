import { setupGoogleAccount } from "./google-account.js";
const localPrefix = "coach:log:v1:";
const ownerPrefix = "coach:owner-log:v1:";
const accountSlot = "coach:cloud:google";
export const entryPrefix = () =>
  localStorage.getItem(accountSlot) ? ownerPrefix : localPrefix;
const keySlot = "coach:cloud:key";
const baseSlot = "coach:cloud:baseline:v1";
const connection = () =>
  localStorage.getItem(accountSlot) ? "session" : localStorage.getItem(keySlot);
const el = (id) => document.getElementById(id);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function localEntries() {
  const prefix = entryPrefix();
  return Object.fromEntries(
    Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => [
        k.slice(prefix.length),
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
  let configured = false;
  function expireSession() {
    if (!localStorage.getItem(accountSlot)) return;
    localStorage.removeItem(accountSlot);
    conflictIds = [];
    controls();
    render();
  }
  const account = setupGoogleAccount({
    legacyKey: () => localStorage.getItem(keySlot),
    onConfig(value) {
      configured = value;
      controls();
    },
    onExpired: expireSession,
    onLogin(email) {
      // Move the local-only journal only after the server has authenticated the owner.
      for (const key of Object.keys(localStorage).filter((k) =>
        k.startsWith(localPrefix),
      )) {
        const target = ownerPrefix + key.slice(localPrefix.length);
        if (localStorage.getItem(target) === null)
          localStorage.setItem(target, localStorage.getItem(key));
        localStorage.removeItem(key);
      }
      localStorage.setItem(accountSlot, email);
      localStorage.removeItem(keySlot);
      controls();
      render();
      schedule();
    },
  });
  function controls() {
    const connected = Boolean(connection());
    const signedIn = Boolean(localStorage.getItem(accountSlot));
    form.hidden = configured || connected;
    el("cloud-disconnect").textContent = signedIn
      ? "Sign out"
      : "Disconnect this browser";
    el("disconnect-note").textContent = signedIn
      ? "Signing out hides this account’s downloaded entries."
      : "Downloaded entries stay on this device.";
    el("cloud-actions").hidden = !connected;
    conflict.hidden = !connected || !conflictIds.length;
    if (!connected) status.textContent = "Saved on this device.";
  }
  function schedule() {
    if (!connection()) return;
    if (busy) {
      queued = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => sync(), 250);
  }
  async function exchange(token, changes) {
    const res = await fetch("/api/log", {
      method: "POST",
      credentials: token === "session" ? "same-origin" : "omit",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(token === "session"
          ? { "X-Coach-Account": "1" }
          : { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify({ changes }),
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 401) {
      if (token === "session") expireSession();
      if (configured || token === "session") {
        localStorage.removeItem(keySlot);
        controls();
        account.refresh();
        throw new Error(
          "Sign in with the Google account linked to this journal.",
        );
      }
      throw new Error("Access key was rejected. Reconnect your journal.");
    }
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
    const token = newKey || connection();
    if (!token) return controls();
    busy = true;
    form.querySelector("button").disabled = true;
    status.textContent = "Syncing…";
    async function reconcile() {
      const previousKey = connection();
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
      if (previousKey !== connection()) return;
      // A local set or meal may have been edited while the network request ran.
      const current = localEntries();
      for (const [id, record] of Object.entries(records)) {
        if (conflicts.includes(id)) continue;
        if (same(current[id], before[id])) {
          const raw = record.entry && JSON.stringify(record.entry);
          if (raw && !same(current[id], record.entry))
            localStorage.setItem(entryPrefix() + id, raw);
          if (!raw && current[id]) localStorage.removeItem(entryPrefix() + id);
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
        localStorage.setItem(entryPrefix() + id, JSON.stringify(record.entry));
      else localStorage.removeItem(entryPrefix() + id);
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
  el("cloud-disconnect").onclick = async () => {
    if (localStorage.getItem(accountSlot)) {
      try {
        await account.logout();
        expireSession();
        await account.refresh();
      } catch {
        status.textContent = "Could not sign out. Reconnect and try again.";
        return;
      }
    }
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
    if (key === null || key === keySlot || key === accountSlot) {
      controls();
      render();
      schedule();
    }
    if (key?.startsWith(entryPrefix())) schedule();
  });
  setInterval(() => {
    if (!document.hidden && document.body.dataset.view === "log") schedule();
  }, 60000);
  controls();
  schedule();
  return schedule;
}
