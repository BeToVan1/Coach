import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import handler, { mergeChanges } from "../api/log.js";

test("journal merging preserves concurrent edits, idempotent retries and deletions", () => {
  const records = {};
  const save = (version, entry) =>
    mergeChanges(records, [{ id: "a", version, entry }]);
  assert.equal(save(0, { name: "Lunch" }).modified, true);
  assert.equal(save(0, { name: "Lunch" }).modified, false);
  assert.deepEqual(save(0, { name: "Snack" }).conflicts, ["a"]);
  assert.equal(save(1, null).modified, true);
  assert.deepEqual(save(0, { name: "Lunch" }).conflicts, ["a"]);
  assert.equal(records.a.entry, null);
  assert.equal(save(2, { name: "Snack" }).modified, true);
});

test("anonymous requests and malformed entries never reach private storage", async () => {
  const old = process.env.COACH_LOG_KEY_HASH;
  const token = "z".repeat(43);
  process.env.COACH_LOG_KEY_HASH = createHash("sha256")
    .update(token)
    .digest("hex");
  try {
    const res = {
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      end() {},
    };
    await handler({ method: "POST", headers: {} }, res);
    assert.equal(res.code, 401);
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer " + token },
        body: { changes: [{ id: "bad" }] },
      },
      res,
    );
    assert.equal(res.code, 400);
  } finally {
    if (old === undefined) delete process.env.COACH_LOG_KEY_HASH;
    else process.env.COACH_LOG_KEY_HASH = old;
  }
});
