import "dotenv/config";
import { mkdir } from "node:fs/promises";
import { getConfig } from "./config.js";
import { createDatabase, migrateDatabase, verifyDatabase } from "./database.js";
import { seedDatabase } from "./db.js";
import { createSupabaseAuth } from "./auth.js";
import { createApp } from "./app.js";

const config = getConfig();
const embedded = !config.databaseUrl;
if (embedded) await mkdir("data", { recursive: true });
const db = await createDatabase({
  url: config.databaseUrl,
  embedded,
  path: embedded ? config.localDatabasePath : undefined,
});
if (embedded) {
  await migrateDatabase(db);
  await seedDatabase(db);
} else await verifyDatabase(db);
const app = createApp({ db, auth: createSupabaseAuth(config), config });
const server = app.listen(config.port, "0.0.0.0", () =>
  console.log(
    `Seekquel API ready on port ${config.port}${embedded ? " (local PostgreSQL; Supabase account setup required)" : ""}`,
  ),
);
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  server.close();
  await db.close();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
