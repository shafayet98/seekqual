import test from "node:test";
import assert from "node:assert/strict";
import viteConfig from "../vite.config.js";
import { request, cookieFrom } from "./request.js";

process.env.NODE_ENV = "test";
process.env.OPENAI_API_KEY = "";
const { app } = await import("./harness.js");
const { db } = await import("./harness.js");
test.after(() => db.close());

test("the development proxy preserves the browser host for registration and sign-in", async () => {
  const proxy = viteConfig.server.proxy["/api"];
  assert.equal(typeof proxy, "object", "Vite's string shorthand rewrites Host");
  assert.equal(proxy.changeOrigin, false);

  const browserOrigin = "http://localhost:5173";
  const headers = {
    host: proxy.changeOrigin
      ? new URL(proxy.target).host
      : new URL(browserOrigin).host,
    origin: browserOrigin,
    "sec-fetch-site": "same-origin",
  };
  const credentials = {
    email: "proxy-reader@example.com",
    password: "a-proxy-test-password",
  };
  const registered = await request(app, "POST", "/api/auth/register", {
    headers,
    body: { name: "Proxy Reader", ...credentials },
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.json));
  const cookie = cookieFrom(registered);
  const me = await request(app, "GET", "/api/auth/me", { headers, cookie });
  assert.equal(me.json.user.name, "Proxy Reader");
  assert.equal(
    (await request(app, "POST", "/api/auth/logout", { headers, cookie }))
      .status,
    200,
  );
  const signedIn = await request(app, "POST", "/api/auth/login", {
    headers,
    body: credentials,
  });
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.json));
  assert.equal(signedIn.json.user.id, registered.json.user.id);
});

test("matching browser origins also work with alternate Vite ports and LAN addresses", async () => {
  for (const origin of ["http://localhost:5174", "http://192.168.1.50:5173"]) {
    const result = await request(app, "POST", "/api/auth/logout", {
      headers: {
        host: new URL(origin).host,
        origin,
        "sec-fetch-site": "same-origin",
      },
    });
    assert.equal(result.status, 200, origin);
  }
});

test("rewritten hosts, foreign origins, and untrusted forwarded hosts are still rejected", async () => {
  for (const headers of [
    { host: "127.0.0.1:3001", origin: "http://localhost:5173" },
    { host: "localhost:5173", origin: "https://untrusted.test" },
    { host: "localhost:5173", origin: "null" },
    {
      host: "localhost:5173",
      origin: "http://localhost:5173",
      "sec-fetch-site": "cross-site",
    },
    {
      host: "127.0.0.1:3001",
      origin: "http://localhost:5173",
      "x-forwarded-host": "localhost:5173",
    },
  ]) {
    const result = await request(app, "POST", "/api/auth/logout", { headers });
    assert.equal(result.status, 403, JSON.stringify(headers));
  }
});
