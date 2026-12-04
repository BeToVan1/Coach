import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { accountHandler, mayRead } from "../server/account.js";

test("only a verified Google identity with the original key can claim; only the owner can return", async (t) => {
  const key = "x".repeat(43);
  const previous = [
    process.env.COACH_LOG_KEY_HASH,
    process.env.GOOGLE_CLIENT_ID,
  ];
  process.env.COACH_LOG_KEY_HASH = createHash("sha256")
    .update(key)
    .digest("hex");
  process.env.GOOGLE_CLIENT_ID = "test-audience";
  t.after(() =>
    ["COACH_LOG_KEY_HASH", "GOOGLE_CLIENT_ID"].forEach((k, i) => {
      if (previous[i] === undefined) delete process.env[k];
      else process.env[k] = previous[i];
    }),
  );
  let owner, session;
  const store = {
    owner: async () => owner,
    claim: async (identity) => (owner ??= { sub: identity.sub }),
    session: async () => session,
    async verify(token, clientId) {
      assert.equal(clientId, "test-audience");
      if (token === "invalid") throw new Error();
      return { sub: token, email: "same@example.org" };
    },
    async signIn(_, identity) {
      session = identity;
    },
    async signOut() {
      session = null;
    },
  };
  const run = async (body, headers = { "x-coach-account": "1" }) => {
    const res = {
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      json(data) {
        this.data = data;
      },
      end() {},
    };
    await accountHandler(store)({ method: "POST", headers, body }, res);
    return res;
  };
  const legacy = { headers: { authorization: "Bearer " + key } };
  assert.equal(await mayRead(legacy, store), true);
  assert.equal((await run({ credential: "invalid", key })).code, 401);
  assert.equal((await run({ credential: "owner", key }, {})).code, 403);
  assert.equal((await run({ credential: "owner" })).code, 409);
  assert.equal((await run({ credential: "owner", key: "bad" })).code, 403);
  assert.equal((await run({ credential: "owner", key })).code, 200);
  assert.equal(await mayRead(legacy, store), false);
  assert.equal(await mayRead({ headers: {} }, store), true);
  assert.equal((await run({ action: "logout" })).code, 204);
  assert.equal(await mayRead({ headers: {} }, store), false);
  assert.equal((await run({ credential: "stranger", key })).code, 403);
  assert.equal((await run({ credential: "owner" })).code, 200);
});
