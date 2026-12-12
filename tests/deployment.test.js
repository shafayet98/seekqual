import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getConfig } from "../server/config.js";
import { createApp } from "../server/app.js";
import { request } from "./request.js";
import { app, db, auth } from "./harness.js";
test.after(() => db.close());
const production = {
  production: true,
  siteUrl: "https://seekqual.example",
  trustProxy: false,
};
test("production requires explicit hosted database, auth, HTTPS, and bounded proxy trust settings", () => {
  assert.throws(() => getConfig({ NODE_ENV: "production" }));
  const env = {
    NODE_ENV: "production",
    SITE_URL: "https://seekqual.example",
    DATABASE_URL: "postgres://unused",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "publishable-test",
  };
  assert.equal(getConfig(env).siteUrl, env.SITE_URL);
  for (const override of [
    { SITE_URL: "http://seekqual.example" },
    { SITE_URL: "https://seekqual.example/path" },
    { TRUST_PROXY: "true" },
    { TRUST_PROXY: "0" },
    { DATABASE_URL: "" },
  ])
    assert.throws(() => getConfig({ ...env, ...override }));
});
test("the API accepts the configured frontend behind a host-rewriting proxy and rejects foreign origins", async () => {
  const app = createApp({ db, auth, config: production });
  assert.equal(
    (
      await request(app, "POST", "/api/auth/logout", {
        headers: {
          host: "seekqual-api.up.railway.app",
          origin: production.siteUrl,
          "sec-fetch-site": "same-origin",
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/logout", {
        headers: {
          host: "seekqual-api.up.railway.app",
          origin: "https://untrusted.example",
          "x-forwarded-host": "seekqual.example",
        },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/logout", {
        headers: {
          host: "untrusted.example",
          origin: "https://untrusted.example",
        },
      })
    ).status,
    403,
  );
  assert.equal((await request(app, "GET", "/health")).json.ok, true);
});
test("deployment files send API paths to Railway before the SPA fallback, and CI includes build and tests", async () => {
  const vercel = JSON.parse(await readFile("vercel.json", "utf8"));
  assert.equal(vercel.framework, "vite");
  assert.equal(vercel.rewrites[0].source, "/api/:path*");
  assert.match(vercel.rewrites[0].destination, /^https:\/\/.+\/api\/:path\*$/);
  assert.equal(vercel.outputDirectory, "dist");
  const railway = JSON.parse(await readFile("railway.json", "utf8"));
  assert.equal(railway.deploy.healthcheckPath, "/health");
  assert.equal(railway.deploy.startCommand, "node server/index.js");
  const ci = await readFile(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /npm test/);
  assert.match(ci, /npm run build/);
  assert.match(ci, /npm ci/);
});
test("credential-less local startup reports account availability without exposing secrets", async () => {
  const { createSupabaseAuth } = await import("../server/auth.js");
  const local = createApp({
    db,
    auth: createSupabaseAuth({
      production: false,
      siteUrl: "http://seekquel.test",
    }),
    config: { production: false, siteUrl: "http://seekquel.test" },
  });
  const status = await request(local, "GET", "/api/config");
  assert.equal(status.json.authConfigured, false);
  assert(!JSON.stringify(status.json).includes("SUPABASE"));
  assert.equal((await request(local, "GET", "/api/puzzles")).status, 200);
});
