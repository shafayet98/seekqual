import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { createDatabase, migrateDatabase } from "../server/database.js";
import { importLegacyData } from "../server/import-legacy.js";
import { seedDatabase } from "../server/db.js";
import { generatePuzzle } from "../server/puzzle.js";
import { seedPuzzles } from "../server/seeds.js";

test("legacy import preserves IDs, avatars, puzzles, saves and results without importing local passwords or sending mail", async () => {
  const db = await createDatabase({ embedded: true });
  const id = randomUUID(),
    library = randomUUID(),
    puzzle = randomUUID();
  const template = seedPuzzles[0];
  const base = {
    title: template.title,
    book: template.book,
    author: template.author,
    description: template.description,
    category: template.category,
    color: template.color,
    cover: template.cover,
    difficulty: template.difficulty,
    data: JSON.stringify(generatePuzzle(template.words, "easy")),
    published: 1,
    created_at: Date.now(),
  };
  const data = {
    profiles: [
      {
        id,
        email: "legacy@example.com",
        name: "Legacy Reader",
        bio: "Kept from the old app.",
        avatar: Buffer.from("avatar-bytes"),
        difficulty: "easy",
        created_at: Date.now(),
      },
    ],
    puzzles: [
      { ...base, id: library, creator_id: null },
      { ...base, id: puzzle, creator_id: id, cover: "original" },
    ],
    vocabulary: [
      { word: "legacy", data: '{"definition":"An original definition"}' },
    ],
    saved: [{ user_id: id, puzzle_id: puzzle, created_at: Date.now() }],
    attempts: [
      {
        id: randomUUID(),
        puzzle_id: puzzle,
        user_id: id,
        owner_key: `user:${id}`,
        started_at: 1000,
        completed_at: 6000,
        elapsed_ms: 5000,
        found: "{}",
      },
    ],
  };
  const identities = new Map(),
    created = [];
  const admin = {
    async getUserById(id) {
      return identities.has(id)
        ? { data: { user: identities.get(id) } }
        : { data: { user: null }, error: { status: 404 } };
    },
    async createUser(user) {
      created.push(user);
      identities.set(user.id, user);
      return { data: { user } };
    },
  };
  try {
    await migrateDatabase(db);
    await importLegacyData(db, admin, data);
    await seedDatabase(db);
    assert.equal(created.length, 1);
    assert.equal(created[0].id, id);
    assert.equal(created[0].email_confirm, false);
    assert(created[0].password.length >= 48);
    const profile = await db.get("SELECT * FROM profiles WHERE id=?", [id]);
    assert.equal(profile.bio, data.profiles[0].bio);
    assert.deepEqual(Buffer.from(profile.avatar), data.profiles[0].avatar);
    assert(!("password" in profile));
    assert.equal(
      (
        await db.get(
          "SELECT count(*)::int AS count FROM puzzles WHERE creator_id IS NULL",
        )
      ).count,
      6,
    );
    assert.equal(
      (await db.get("SELECT elapsed_ms FROM attempts WHERE user_id=?", [id]))
        .elapsed_ms,
      5000,
    );
    assert(await db.get("SELECT * FROM saved WHERE user_id=?", [id]));
    await db.run("UPDATE profiles SET name=? WHERE id=?", [
      "Edited after import",
      id,
    ]);
    await importLegacyData(db, admin, data);
    assert.equal(created.length, 1);
    assert.equal(
      (await db.get("SELECT name FROM profiles WHERE id=?", [id])).name,
      "Edited after import",
    );
  } finally {
    await db.close();
  }
});
test("import preview opens SQLite read-only and does not connect to cloud services", async () => {
  const dir = await mkdtemp(join(tmpdir(), "seekquel-import-test-"));
  const file = join(dir, "legacy.db");
  try {
    const source = new DatabaseSync(file);
    source.exec(
      "CREATE TABLE users(id TEXT,email TEXT,name TEXT,bio TEXT,avatar BLOB,difficulty TEXT,created_at INTEGER,password TEXT); CREATE TABLE puzzles(id TEXT); CREATE TABLE vocabulary(word TEXT); CREATE TABLE saved(user_id TEXT); CREATE TABLE attempts(id TEXT)",
    );
    source.close();
    const before = createHash("sha256")
      .update(await readFile(file))
      .digest("hex");
    const result = spawnSync(
      process.execPath,
      ["scripts/import-sqlite.js", "--source", file],
      {
        encoding: "utf8",
        timeout: 10000,
        env: {
          ...process.env,
          DOTENV_CONFIG_PATH: join(dir, "absent.env"),
          DATABASE_URL: "postgresql://must-not-connect.invalid/db",
          SUPABASE_URL: "https://must-not-connect.invalid",
          SUPABASE_SECRET_KEY: "unused-test-key",
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Read-only preview/);
    assert.equal(
      createHash("sha256")
        .update(await readFile(file))
        .digest("hex"),
      before,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
