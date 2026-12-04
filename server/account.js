import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { get, put, del } from "@vercel/blob";
import { OAuth2Client } from "google-auth-library";

const google = new OAuth2Client();
const ownerPath = "account/owner.json";
const cookie = "__Host-coach_session";
const lifetime = 30 * 86400;
const hash = (value) => createHash("sha256").update(value).digest();
const options = {
  access: "private",
  addRandomSuffix: false,
  allowOverwrite: false,
  contentType: "application/json",
};

async function read(path) {
  const result = await get(path, { access: "private", useCache: false });
  return result ? new Response(result.stream).json() : null;
}
export function matchesKey(value) {
  const expected = process.env.COACH_LOG_KEY_HASH ?? "";
  return (
    typeof value === "string" &&
    /^[\w-]{43}$/.test(value) &&
    /^[a-f\d]{64}$/.test(expected) &&
    timingSafeEqual(hash(value), Buffer.from(expected, "hex"))
  );
}
export const accountStore = {
  owner: () => read(ownerPath),
  async claim(identity) {
    try {
      await put(ownerPath, JSON.stringify({ sub: identity.sub }), options);
    } catch (error) {
      // Concurrent claims must both consult the immutable winner.
      if (!(await read(ownerPath))) throw error;
    }
    return read(ownerPath);
  },
  async verify(credential, clientId) {
    const ticket = await google.verifyIdToken({
      idToken: credential,
      audience: clientId,
    });
    const { sub, email, email_verified } = ticket.getPayload();
    if (!sub || !email_verified || !email)
      throw new Error("Unverified account");
    return { sub, email };
  },
  async signIn(res, identity) {
    const token = randomBytes(32).toString("base64url");
    const until = new Date(Date.now() + lifetime * 1000);
    await put(
      sessionPath(token),
      JSON.stringify({ ...identity, expires: until.getTime() }),
      { ...options, ttlDays: 30 },
    );
    setCookie(res, token, lifetime);
  },
  async signOut(req, res) {
    const token = cookieToken(req);
    if (token) await del(sessionPath(token));
    setCookie(res, "", 0);
  },
  async session(req) {
    const token = cookieToken(req);
    if (!token) return null;
    const session = await read(sessionPath(token));
    return session && session.expires > Date.now() ? session : null;
  },
};
function sessionPath(token) {
  return "account/sessions/" + hash(token).toString("hex") + ".json";
}
function cookieToken(req) {
  return (req.headers.cookie ?? "")
    .split(/;\s*/)
    .find((c) => c.startsWith(cookie + "="))
    ?.slice(cookie.length + 1)
    .match(/^[\w-]{43}$/)?.[0];
}
function setCookie(res, token, age) {
  res.setHeader(
    "Set-Cookie",
    cookie +
      "=" +
      token +
      "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" +
      age,
  );
}
export async function mayRead(req, store = accountStore) {
  const key = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
  if (key) return matchesKey(key) && !(await store.owner());
  const session = await store.session(req);
  return Boolean(session && session.sub === (await store.owner())?.sub);
}

export function accountHandler(store) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const clientId = process.env.GOOGLE_CLIENT_ID || null;
      if (req.method === "GET") {
        const session = await store.session(req);
        return res
          .status(200)
          .json({ clientId, email: session?.email ?? null });
      }
      if (req.method !== "POST") return res.status(405).end();
      // Only our own JS client can set this header; this endpoint does not grant CORS.
      if (req.headers["x-coach-account"] !== "1") return res.status(403).end();
      if (req.body?.action === "logout") {
        await store.signOut(req, res);
        return res.status(204).end();
      }
      if (!clientId) return res.status(503).end();
      if (
        typeof req.body?.credential !== "string" ||
        req.body.credential.length > 12000
      )
        return res.status(400).end();
      let identity;
      try {
        identity = await store.verify(req.body.credential, clientId);
      } catch {
        return res.status(401).end();
      }
      let owner = await store.owner();
      if (!owner) {
        if (!req.body.key)
          return res.status(409).json({ claim: true, email: identity.email });
        if (!matchesKey(req.body.key))
          return res.status(403).json({ error: "key" });
        owner = await store.claim(identity);
      }
      if (owner?.sub !== identity.sub)
        return res.status(403).json({ error: "owner" });
      await store.signIn(res, identity);
      return res.status(200).json({ email: identity.email });
    } catch {
      return res.status(503).end();
    }
  };
}
