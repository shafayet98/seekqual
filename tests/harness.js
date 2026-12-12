import { createDatabase, migrateDatabase } from "../server/database.js";
import { seedDatabase } from "../server/db.js";
import { createApp } from "../server/app.js";
import { createFakeAuth } from "./fake-auth.js";

// Always a new in-memory PostgreSQL engine. Never read DATABASE_URL or .env here.
export const db = await createDatabase({ embedded: true });
await migrateDatabase(db);
await seedDatabase(db);
export const auth = createFakeAuth();
export const config = {
  production: false,
  siteUrl: "http://seekquel.test",
  trustProxy: false,
};
export const app = createApp({ db, auth, config });
