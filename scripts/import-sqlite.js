import "dotenv/config";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { createDatabase, verifyDatabase } from "../server/database.js";
import { importLegacyData } from "../server/import-legacy.js";

const args = process.argv.slice(2);
const sourceFlag = args.indexOf("--source");
if (sourceFlag >= 0 && !args[sourceFlag + 1])
  throw new Error("Provide a path after --source.");
const source = resolve(
  sourceFlag >= 0 ? args[sourceFlag + 1] : "data/seekquel.db",
);
const sqlite = new DatabaseSync(source, { readOnly: true });
let data;
try {
  sqlite.exec("BEGIN");
  data = {
    profiles: sqlite
      .prepare(
        "SELECT id,email,name,bio,avatar,difficulty,created_at FROM users",
      )
      .all(),
    puzzles: sqlite.prepare("SELECT * FROM puzzles").all(),
    vocabulary: sqlite.prepare("SELECT * FROM vocabulary").all(),
    saved: sqlite.prepare("SELECT * FROM saved").all(),
    attempts: sqlite.prepare("SELECT * FROM attempts").all(),
  };
} finally {
  sqlite.close();
}
console.log(
  `Source contains ${data.profiles.length} accounts, ${data.puzzles.length} puzzles, ${data.attempts.length} play sessions.`,
);
if (!args.includes("--apply")) {
  console.log(
    "Read-only preview. Nothing was changed. Add --apply only after configuring a separate Seekquel Supabase project and running db:migrate.",
  );
  console.log(
    "Imported accounts need trusted administrator-assisted password setup. Local scrypt passwords are not copied; no emails are sent by this command.",
  );
} else {
  if (
    !process.env.DATABASE_URL ||
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY
  )
    throw new Error(
      "Set DATABASE_URL, SUPABASE_URL and SUPABASE_SECRET_KEY before importing.",
    );
  const db = await createDatabase({ url: process.env.DATABASE_URL });
  try {
    await verifyDatabase(db);
    const client = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    await importLegacyData(db, client.auth.admin, data);
    console.log(
      "Import completed. The SQLite source was preserved. Existing PostgreSQL rows were not overwritten. Accounts need trusted administrator-assisted password setup before sign-in.",
    );
  } catch (error) {
    console.error("Import failed:", error.code || error.name);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
