import { readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

async function files(path) {
  const result = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const child = `${path}/${entry.name}`;
    if (entry.isDirectory()) result.push(...(await files(child)));
    else if (entry.name.endsWith(".js")) result.push(child);
  }
  return result;
}
for (const path of ["server", "scripts", "shared", "tests", "public"])
  for (const file of await files(path)) {
    const result = spawnSync(process.execPath, ["--check", file], {
      encoding: "utf8",
    });
    if (result.status) {
      process.stderr.write(result.stderr);
      process.exit(1);
    }
  }
for (const name of ["vercel.json", "railway.json", "package.json"])
  JSON.parse(await readFile(name, "utf8"));
const template = await readFile(".env.example", "utf8");
for (const line of template.split("\n"))
  if (
    /^(OPENAI_API_KEY|DATABASE_URL|SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY)=.+/.test(
      line,
    )
  )
    throw new Error("Keep credentials empty in .env.example.");
console.log(
  "JavaScript syntax, deployment JSON, and environment template checks passed.",
);
