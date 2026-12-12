import "dotenv/config";
import { createDatabase, migrateDatabase } from "../server/database.js";
import { seedDatabase } from "../server/db.js";

if (!process.env.DATABASE_URL)
  throw new Error(
    "Set DATABASE_URL in .env to the Seekquel Supabase session-pooler connection string.",
  );
const db = await createDatabase({ url: process.env.DATABASE_URL });
try {
  if (process.argv[2] === "migrate") {
    await migrateDatabase(db);
    console.log("Database migrations applied.");
  } else if (process.argv[2] === "seed") {
    await seedDatabase(db);
    console.log("Sample library seeded; existing puzzles were preserved.");
  } else throw new Error("Use npm run db:migrate or npm run db:seed.");
} catch (error) {
  console.error("Database command failed:", error.code || error.name);
  process.exitCode = 1;
} finally {
  await db.close();
}
