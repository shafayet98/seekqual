import { readFile, writeFile } from "node:fs/promises";

const input = process.argv[2];
let url;
try {
  url = new URL(input);
} catch {
  throw new Error(
    "Usage: npm run configure:vercel -- https://YOUR-API.up.railway.app",
  );
}
if (
  url.protocol !== "https:" ||
  url.username ||
  url.password ||
  url.pathname !== "/" ||
  url.search ||
  url.hash ||
  url.hostname.endsWith(".invalid")
)
  throw new Error(
    "Provide the public HTTPS origin of your Seekquel Railway API.",
  );
const path = new URL("../vercel.json", import.meta.url);
const config = JSON.parse(await readFile(path, "utf8"));
config.rewrites.find((rule) => rule.source === "/api/:path*").destination =
  `${url.origin}/api/:path*`;
await writeFile(path, JSON.stringify(config, null, 2) + "\n");
console.log(
  "Updated the local Vercel API rewrite. Review and commit vercel.json before connecting or redeploying the Vercel project.",
);
