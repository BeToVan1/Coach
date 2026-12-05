import { mayRead } from "../server/account.js";
import { isDeepStrictEqual } from "node:util";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";

const file = "journal/v1.json";
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const finite = (value) => Number.isFinite(value) && value >= 0;

function validChange(change) {
  if (
    !change ||
    !uuid.test(change.id) ||
    !Number.isSafeInteger(change.version) ||
    change.version < 0
  )
    return false;
  const e = change.entry;
  if (e === null) return true;
  if (
    !e ||
    e.id !== change.id ||
    !/^\d{4}-\d{2}-\d{2}$/.test(e.day) ||
    !finite(e.created) ||
    typeof e.name !== "string" ||
    !e.name.trim() ||
    e.name.length > 120
  )
    return false;
  const common = ["id", "kind", "name", "day", "created"];
  if (e.kind === "set")
    return (
      Object.keys(e).every((k) =>
        [...common, "reps", "load", "unit", "cue"].includes(k),
      ) &&
      Number.isSafeInteger(e.reps) &&
      e.reps >= 0 &&
      (e.load == null || finite(e.load)) &&
      (e.unit == null ? e.load == null : ["lb", "kg"].includes(e.unit)) &&
      (e.cue == null || (typeof e.cue === "string" && e.cue.length <= 2000))
    );
  const macros = ["kcal", "protein", "carbs", "fat"];
  const estimate = e.estimate;
  return (
    e.kind === "meal" &&
    Object.keys(e).every((k) => [...common, ...macros, "estimate"].includes(k)) &&
    (estimate == null || (Number.isSafeInteger(estimate.fdcId) && estimate.fdcId > 0 &&
      Number.isFinite(estimate.grams) && estimate.grams > 0 && estimate.grams <= 10000 &&
      Object.keys(estimate).every(k => ["fdcId", "grams"].includes(k)))) &&
    macros.some((k) => finite(e[k])) &&
    macros.every((k) => e[k] == null || finite(e[k]))
  );
}

export function mergeChanges(records, changes) {
  const conflicts = [];
  let modified = false;
  for (const { id, version, entry } of changes) {
    const previous = records[id];
    if (isDeepStrictEqual(previous?.entry ?? null, entry)) continue;
    if ((previous?.version ?? 0) !== version) {
      conflicts.push(id);
      continue;
    }
    records[id] = { version: version + 1, entry };
    modified = true;
  }
  return { records, conflicts, modified };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Origin");
  const origin = req.headers.origin;
  if (
    origin &&
    (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin) ||
      origin === "https://" + req.headers.host)
  ) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).end();
  // Cookie requests require JSON plus a non-simple header to prevent cross-site writes.
  if (!req.headers.authorization && req.headers["x-coach-account"] !== "1")
    return res.status(401).end();
  const changes = req.body?.changes;
  if (
    !Array.isArray(changes) ||
    changes.length > 250 ||
    !changes.every(validChange) ||
    new Set(changes.map((c) => c.id)).size !== changes.length
  )
    return res.status(400).end();
  try {
    if (!(await mayRead(req))) return res.status(401).end();
    for (let attempt = 0; attempt < 4; attempt++) {
      const latest = await get(file, { access: "private", useCache: false });
      const records = latest ? await new Response(latest.stream).json() : {};
      const { conflicts, modified } = mergeChanges(records, changes);
      if (modified) {
        try {
          await put(file, JSON.stringify(records), {
            access: "private",
            addRandomSuffix: false,
            contentType: "application/json",
            allowOverwrite: Boolean(latest),
            ...(latest && { ifMatch: latest.blob.etag }),
          });
        } catch (error) {
          // Two first writes can also race to create the empty journal.
          if (
            error instanceof BlobPreconditionFailedError ||
            (!latest && /already exists/i.test(error.message))
          )
            continue;
          throw error;
        }
      }
      return res.status(200).json({ records, conflicts });
    }
  } catch {
    /* A failed storage operation leaves the device's changes pending. */
  }
  return res.status(503).end();
}
