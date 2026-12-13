import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createSupabaseAuth } from "../server/auth.js";

const userId = randomUUID(),
  sessionId = randomUUID(),
  forgedUserId = randomUUID();
const user = {
  id: userId,
  email: "verified@example.com",
  aud: "authenticated",
  user_metadata: { name: "Verified Reader" },
  created_at: new Date().toISOString(),
};
const token = [
  Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  ),
  Buffer.from(
    JSON.stringify({
      sub: userId,
      session_id: sessionId,
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      aud: "authenticated",
    }),
  ).toString("base64url"),
  "test-signature",
].join(".");
const session = {
  access_token: token,
  refresh_token: "test-refresh-token",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
  token_type: "bearer",
  user: { ...user, id: forgedUserId },
};
const cookies = {
  "sb-example-auth-token":
    "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"),
};
const originalFetch = globalThis.fetch;
test.after(() => {
  globalThis.fetch = originalFetch;
});
function res() {
  return { cookie() {}, clearCookie() {} };
}
test("the actual Supabase SDK verifies identity remotely instead of trusting the cookie user", async () => {
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://example.supabase.co/auth/v1/user");
    assert.equal(
      new Headers(options.headers).get("authorization"),
      `Bearer ${token}`,
    );
    calls++;
    return new Response(JSON.stringify(user), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    supabaseKey: "test-publishable-key",
    production: false,
    siteUrl: "http://seekquel.test",
  });
  const identity = await auth.resolve({ cookies: { ...cookies } }, res());
  assert.equal(identity.user.id, userId);
  assert.notEqual(identity.user.id, forgedUserId);
  assert.equal(identity.sessionId, sessionId);
  assert.equal(calls, 1);
});
test("a revoked or invalid Supabase token is never replaced with an unverified cookie identity", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ code: "bad_jwt", message: "Invalid JWT" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    supabaseKey: "test-publishable-key",
    production: false,
    siteUrl: "http://seekquel.test",
  });
  assert.equal(await auth.resolve({ cookies: { ...cookies } }, res()), null);
});
test("an unconfigured provider permits guest browsing and refuses account operations", async () => {
  const auth = createSupabaseAuth({
    production: false,
    siteUrl: "http://seekquel.test",
  });
  assert.equal(auth.configured, false);
  assert.equal(await auth.resolve({ cookies: {} }, res()), null);
  await assert.rejects(
    auth.signIn({ cookies: {} }, res(), "reader@example.com", "password"),
    (e) => e.status === 503,
  );
});

test("email token verification works through the real SDK without a signup browser cookie", async () => {
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://example.supabase.co/auth/v1/verify");
    assert.equal(options.method, "POST");
    const body = JSON.parse(options.body);
    assert.equal(body.token_hash, "email-token-hash");
    assert.equal(body.type, "email");
    assert.equal(body.code_verifier, undefined);
    calls++;
    return new Response(JSON.stringify({ ...session, user }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    supabaseKey: "test-publishable-key",
    production: true,
    siteUrl: "https://seekquel.test",
  });
  const savedCookies = [];
  const identity = await auth.verifySignup(
    { cookies: {} },
    { cookie: (...args) => savedCookies.push(args), clearCookie() {} },
    "email-token-hash",
  );
  assert.equal(identity.user.id, userId);
  assert.equal(identity.sessionId, sessionId);
  assert.equal(calls, 1);
  assert(savedCookies.length > 0);
  assert(savedCookies.every(([, , options]) => options.httpOnly && options.secure));
});

test("rejected email tokens never create an identity or session cookie", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    code: "otp_expired", message: "Token has expired or is invalid",
  }), { status: 403, headers: { "Content-Type": "application/json" } });
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    supabaseKey: "test-publishable-key",
    siteUrl: "https://seekquel.test",
  });
  const savedCookies = [];
  await assert.rejects(auth.verifySignup(
    { cookies: {} }, { cookie: (...args) => savedCookies.push(args), clearCookie() {} }, "expired-token",
  ), /expired/);
  assert.equal(savedCookies.length, 0);
});
