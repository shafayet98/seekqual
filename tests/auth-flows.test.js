import test from "node:test";
import assert from "node:assert/strict";
import { app, db, auth } from "./harness.js";
import { request, cookieFrom } from "./request.js";

test.after(() => db.close());
const credentials = {
  name: "Recovery Reader",
  email: "recovery@example.com",
  password: "first-password",
};
let cookie, userId;
test("confirmation-required signup explains the next step without signing in", async () => {
  auth.confirmation = true;
  const result = await request(app, "POST", "/api/auth/register", {
    body: { ...credentials, email: "confirmation@example.com" },
  });
  auth.confirmation = false;
  assert.equal(result.status, 201);
  assert.equal(result.json.requiresEmailConfirmation, true);
  assert(!result.json.user);
  assert(!cookieFrom(result));
  assert.equal((await request(app, "GET", "/api/auth/me")).json.user, null);
});
test("signup confirmation works without the original cookies, is single use, and cannot reset passwords", async () => {
  const tokenHash = auth.issueSignupToken("confirmation@example.com");
  const preview = await request(app, "GET", `/api/auth/confirm-email?tokenHash=${tokenHash}`);
  assert.equal(preview.status, 404);
  const confirmed = await request(app, "POST", "/api/auth/confirm-email", {
    body: { tokenHash, type: "recovery", next: "/reset-password" },
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.json.user.email, "confirmation@example.com");
  const cookie = cookieFrom(confirmed);
  assert.equal((await request(app, "GET", "/api/auth/me", { cookie })).json.user.id, confirmed.json.user.id);
  assert.equal((await request(app, "GET", "/api/auth/recovery", { cookie })).json.valid, false);
  assert.equal((await request(app, "POST", "/api/auth/reset-password", {
    cookie, body: { newPassword: "cannot-reset-from-confirmation" },
  })).status, 403);
  const replay = await request(app, "POST", "/api/auth/confirm-email", { body: { tokenHash } });
  assert.equal(replay.status, 400);
  assert(!cookieFrom(replay));
  assert.equal((await request(app, "POST", "/api/auth/confirm-email", { body: {} })).status, 400);
});
test("confirmation email requests do not reveal whether an account exists", async () => {
  const known = await request(app, "POST", "/api/auth/resend-confirmation", {
    body: { email: "confirmation@example.com" },
  });
  const unknown = await request(app, "POST", "/api/auth/resend-confirmation", {
    body: { email: "unknown@example.com" },
  });
  assert.equal(known.status, 200);
  assert.deepEqual(known.json, unknown.json);
  assert.deepEqual(auth.confirmationEmails, ["confirmation@example.com", "unknown@example.com"]);
});
test("recovery emails do not reveal whether the account exists", async () => {
  const signup = await request(app, "POST", "/api/auth/register", {
    body: credentials,
  });
  cookie = cookieFrom(signup);
  userId = signup.json.user.id;
  const a = await request(app, "POST", "/api/auth/forgot-password", {
    body: { email: credentials.email },
  });
  const b = await request(app, "POST", "/api/auth/forgot-password", {
    body: { email: "unknown@example.com" },
  });
  assert.equal(a.status, 200);
  assert.deepEqual(a.json, b.json);
  assert.deepEqual(auth.recoveryEmails, [
    credentials.email,
    "unknown@example.com",
  ]);
});
test("normal confirmation codes cannot create password-recovery privileges", async () => {
  const code = auth.issueCode(credentials.email, false);
  const callback = await request(
    app,
    "GET",
    `/api/auth/callback?code=${code}&next=/reset-password`,
  );
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.location, "http://seekquel.test/?confirmed=1");
  const loggedIn = cookieFrom(callback);
  assert.equal(
    (await request(app, "GET", "/api/auth/recovery", { cookie: loggedIn })).json
      .valid,
    false,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/reset-password", {
        cookie: loggedIn,
        body: { newPassword: "unauthorized-reset" },
      })
    ).status,
    403,
  );
});
test("recovery grants are bound to the user, expire, and can only be used once", async () => {
  const code = auth.issueCode(credentials.email, true);
  const callback = await request(
    app,
    "GET",
    `/api/auth/callback?code=${code}&next=https://untrusted.test`,
  );
  assert.equal(
    callback.headers.location,
    "http://seekquel.test/reset-password",
  );
  const recoveryCookie = cookieFrom(callback);
  assert.match(recoveryCookie, /seekquel_recovery=/);
  assert.equal(
    (
      await request(app, "GET", "/api/auth/recovery", {
        cookie: recoveryCookie,
      })
    ).json.valid,
    true,
  );
  const other = await request(app, "POST", "/api/auth/register", {
    body: { ...credentials, email: "other-recovery@example.com" },
  });
  const grantCookie = recoveryCookie
    .split("; ")
    .find((c) => c.startsWith("seekquel_recovery="));
  assert.equal(
    (
      await request(app, "POST", "/api/auth/reset-password", {
        cookie: `${cookieFrom(other)}; ${grantCookie}`,
        body: { newPassword: "cannot-reset-others" },
      })
    ).status,
    403,
  );
  const result = await request(app, "POST", "/api/auth/reset-password", {
    cookie: recoveryCookie,
    body: { newPassword: "a-new-password" },
  });
  assert.equal(result.status, 200);
  assert.equal(result.json.user.id, userId);
  const currentCookie = cookieFrom(result);
  assert.equal(
    (await request(app, "GET", "/api/auth/me", { cookie })).json.user,
    null,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/reset-password", {
        cookie: `${currentCookie}; ${grantCookie}`,
        body: { newPassword: "used-twice-password" },
      })
    ).status,
    403,
  );
  const expiredCode = auth.issueCode(credentials.email, true);
  const expired = await request(
    app,
    "GET",
    `/api/auth/callback?code=${expiredCode}`,
  );
  await db.run("UPDATE password_recoveries SET expires_at=0");
  assert.equal(
    (
      await request(app, "GET", "/api/auth/recovery", {
        cookie: cookieFrom(expired),
      })
    ).json.valid,
    false,
  );
});
test("invalid callback codes redirect only to the configured frontend", async () => {
  const result = await request(
    app,
    "GET",
    "/api/auth/callback?code=invalid&next=https://untrusted.test",
  );
  assert.equal(
    result.headers.location,
    "http://seekquel.test/auth/result?error=link",
  );
  const recovery = await request(app, "GET", "/api/auth/callback?code=invalid&next=/reset-password");
  assert.equal(recovery.headers.location, "http://seekquel.test/auth/result?error=link&flow=recovery");
});
test("concurrent starts reuse one attempt, and concurrent word discoveries are both saved", async () => {
  const login = await request(app, "POST", "/api/auth/login", {
    body: { email: credentials.email, password: "a-new-password" },
  });
  const cookie = cookieFrom(login);
  const p = await db.get("SELECT * FROM puzzles WHERE cover='alice'");
  const data = JSON.parse(p.data);
  const starts = await Promise.all(
    Array.from({ length: 3 }, () =>
      request(app, "POST", `/api/puzzles/${p.id}/attempts`, { cookie }),
    ),
  );
  assert(starts.every((r) => r.status === 200));
  assert.equal(new Set(starts.map((r) => r.json.id)).size, 1);
  const id = starts[0].json.id;
  const outcomes = await Promise.all(
    data.words.slice(0, 2).map((word) => {
      const cells = data.placements[word];
      return request(app, "POST", `/api/puzzles/${p.id}/attempts/${id}/words`, {
        cookie,
        body: { start: cells[0], end: cells.at(-1) },
      });
    }),
  );
  assert(outcomes.every((r) => r.status === 200));
  assert.equal(
    Object.keys(
      JSON.parse(
        (await db.get("SELECT found FROM attempts WHERE id=?", [id])).found,
      ),
    ).length,
    2,
  );
});
