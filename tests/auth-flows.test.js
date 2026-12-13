import test from "node:test";
import assert from "node:assert/strict";
import { app, db } from "./harness.js";
import { request, cookieFrom } from "./request.js";

test.after(() => db.close());
const credentials = {
  name: "Password Reader",
  email: "reader@example.com",
  password: "first-password",
};
let cookie, userId;
test("registration signs in immediately and creates the profile without an email step", async () => {
  const result = await request(app, "POST", "/api/auth/register", { body: credentials });
  assert.equal(result.status, 201);
  assert.equal(result.json.user.email, credentials.email);
  assert.equal(result.json.user.name, credentials.name);
  assert(!("requiresEmailConfirmation" in result.json));
  cookie = cookieFrom(result);
  userId = result.json.user.id;
  assert(cookie);
  assert.equal((await request(app, "GET", "/api/auth/me", { cookie })).json.user.id, userId);
});
test("password login works and duplicate registration preserves the existing account", async () => {
  const duplicate = await request(app, "POST", "/api/auth/register", { body: credentials });
  assert.equal(duplicate.status, 409);
  const wrong = await request(app, "POST", "/api/auth/login", {
    body: { email: credentials.email, password: "wrong-password" },
  });
  assert.equal(wrong.status, 401);
  assert(!cookieFrom(wrong));
  const login = await request(app, "POST", "/api/auth/login", { body: credentials });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.id, userId);
});
test("email endpoints are unavailable and old callbacks lead only to password sign-in", async () => {
  for (const path of ["resend-confirmation", "confirm-email", "forgot-password", "reset-password"]) {
    const response = await request(app, "POST", `/api/auth/${path}`, {
      cookie, body: { email: credentials.email, tokenHash: "old-token", newPassword: "cannot-reset-password" },
    });
    assert.equal(response.status, 404, path);
    assert(!cookieFrom(response));
  }
  assert.equal((await request(app, "GET", "/api/auth/recovery", { cookie })).status, 404);
  const legacy = await request(app, "GET", "/api/auth/callback?code=old&next=https://untrusted.test");
  assert.equal(legacy.status, 302);
  assert.equal(legacy.headers.location, "http://seekquel.test/login");
  assert(!cookieFrom(legacy));
});
test("changing a password requires the current password and revokes older sessions", async () => {
  const failed = await request(app, "POST", "/api/profile/password", {
    cookie, body: { currentPassword: "wrong-password", newPassword: "a-new-password" },
  });
  assert.equal(failed.status, 401);
  assert.equal((await request(app, "POST", "/api/profile/password", {
    body: { currentPassword: credentials.password, newPassword: "a-new-password" },
  })).status, 401);
  const changed = await request(app, "POST", "/api/profile/password", {
    cookie, body: { currentPassword: credentials.password, newPassword: "a-new-password" },
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.json.user.id, userId);
  const freshCookie = cookieFrom(changed);
  assert.equal((await request(app, "GET", "/api/auth/me", { cookie })).json.user, null);
  assert.equal((await request(app, "GET", "/api/auth/me", { cookie: freshCookie })).json.user.id, userId);
  assert.equal((await request(app, "POST", "/api/auth/login", { body: credentials })).status, 401);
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
