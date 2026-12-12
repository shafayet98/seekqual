import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createDatabase,
  migrateDatabase,
  verifyDatabase,
} from "../server/database.js";
import { seedDatabase } from "../server/db.js";

test("migrations and seeds are repeatable, protect all public tables, and preserve existing profiles", async () => {
  const db = await createDatabase({ embedded: true });
  try {
    await migrateDatabase(db);
    await migrateDatabase(db);
    await verifyDatabase(db);
    await seedDatabase(db);
    await seedDatabase(db);
    assert.equal(
      (await db.get("SELECT count(*)::int AS count FROM puzzles")).count,
      6,
    );
    const id = randomUUID();
    await db.run(
      "INSERT INTO profiles(id,email,name,created_at) VALUES (?,?,?,?)",
      [id, "schema@example.com", "Schema Reader", Date.now()],
    );
    await seedDatabase(db);
    assert.equal(
      (await db.get("SELECT name FROM profiles WHERE id=?", [id])).name,
      "Schema Reader",
    );
    const tables = await db.all(
      "SELECT relname,relrowsecurity FROM pg_class JOIN pg_namespace ON pg_namespace.oid=pg_class.relnamespace WHERE nspname='public' AND relkind='r'",
    );
    assert.equal(tables.length, 8);
    assert(tables.every((t) => t.relrowsecurity));
    await db.exec(
      "CREATE ROLE anon NOLOGIN; GRANT USAGE ON SCHEMA public TO anon; GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA public TO anon; SET ROLE anon",
    );
    try {
      assert.equal((await db.all("SELECT * FROM profiles")).length, 0);
      assert.equal((await db.all("SELECT * FROM puzzles")).length, 0);
      await assert.rejects(
        db.run(
          "INSERT INTO profiles(id,email,name,created_at) VALUES (?,?,?,?)",
          [randomUUID(), "blocked@example.com", "Blocked Reader", Date.now()],
        ),
      );
    } finally {
      await db.exec("RESET ROLE");
    }
  } finally {
    await db.close();
  }
});
test("changed or missing migrations refuse startup instead of silently changing a hosted database", async () => {
  const db = await createDatabase({ embedded: true });
  try {
    await assert.rejects(verifyDatabase(db), /schema is missing/);
    await migrateDatabase(db);
    await db.run(
      "UPDATE schema_migrations SET checksum='changed' WHERE name='001_initial.sql'",
    );
    await assert.rejects(migrateDatabase(db), /changed after application/);
    await assert.rejects(verifyDatabase(db), /out of date/);
  } finally {
    await db.close();
  }
});
test("the Supabase auth foreign key is installed when auth.users exists and cascades account deletion", async () => {
  const db = await createDatabase({ embedded: true });
  try {
    await db.exec(
      "CREATE SCHEMA auth; CREATE TABLE auth.users(id UUID PRIMARY KEY)",
    );
    await migrateDatabase(db);
    const id = randomUUID();
    await db.run("INSERT INTO auth.users(id) VALUES (?)", [id]);
    await db.run(
      "INSERT INTO profiles(id,email,name,created_at) VALUES (?,?,?,?)",
      [id, "cascade@example.com", "Cascade Reader", Date.now()],
    );
    await db.run(
      "INSERT INTO user_sessions(session_id,user_id,created_at) VALUES (?,?,?)",
      [randomUUID(), id, Date.now()],
    );
    await db.run("DELETE FROM auth.users WHERE id=?", [id]);
    assert.equal(
      await db.get("SELECT id FROM profiles WHERE id=?", [id]),
      undefined,
    );
    assert.equal((await db.all("SELECT * FROM user_sessions")).length, 0);
  } finally {
    await db.close();
  }
});
