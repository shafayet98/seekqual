import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import postgres from "postgres";

const migrationsDirectory = new URL("../migrations/", import.meta.url);
const numericFields = new Set([
  "created_at",
  "started_at",
  "completed_at",
  "elapsed_ms",
  "expires_at",
  "plays",
  "best",
  "completed",
  "words",
  "readers",
  "puzzles",
  "my_best",
  "avatar_length",
  "creator_created_at",
]);
function normalize(rows) {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        value !== null &&
        (typeof value === "bigint" ||
          (numericFields.has(key) && typeof value === "string"))
          ? Number(value)
          : value,
      ]),
    ),
  );
}
function connectionAdapter(query, transaction, close) {
  const adapter = {
    async all(text, values = []) {
      let index = 0;
      const sql = text.replace(/\?/g, () => `$${++index}`);
      return normalize(await query(sql, values));
    },
    async get(text, values = []) {
      return (await adapter.all(text, values))[0];
    },
    async run(text, values = []) {
      return adapter.all(text, values);
    },
    prepare(text) {
      return {
        all: (...values) => adapter.all(text, values),
        get: (...values) => adapter.get(text, values),
        run: (...values) => adapter.run(text, values),
      };
    },
    transaction,
    close,
  };
  return adapter;
}
export async function createDatabase({ url, embedded = false, path } = {}) {
  if (embedded) {
    const { PGlite } = await import("@electric-sql/pglite");
    const engine = new PGlite(path);
    await engine.waitReady;
    const wrap = (engine) =>
      connectionAdapter(
        async (sql, values) => (await engine.query(sql, values)).rows,
        (fn) => engine.transaction((tx) => fn(wrap(tx))),
        () => engine.close(),
      );
    const db = wrap(engine);
    db.embedded = true;
    db.exec = (sql) => engine.exec(sql);
    db.migrationTransaction = (fn) =>
      engine.transaction((tx) =>
        fn({ ...wrap(tx), exec: (sql) => tx.exec(sql) }),
      );
    return db;
  }
  if (!url)
    throw new Error(
      "DATABASE_URL is required. Configure a separate Seekquel Supabase project; see docs/DEPLOYMENT.md.",
    );
  let endpoint;
  try {
    endpoint = new URL(url);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }
  if (!["postgres:", "postgresql:"].includes(endpoint.protocol))
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  endpoint.searchParams.delete("sslmode");
  const sql = postgres(endpoint.toString(), {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 15,
    prepare: false,
    ssl: local
      ? false
      : {
          rejectUnauthorized: true,
          ...(process.env.DATABASE_SSL_CA
            ? { ca: process.env.DATABASE_SSL_CA }
            : {}),
        },
  });
  const wrap = (connection) =>
    connectionAdapter(
      (text, values) => connection.unsafe(text, values),
      (fn) => connection.begin((tx) => fn(wrap(tx))),
      () => sql.end({ timeout: 5 }),
    );
  const db = wrap(sql);
  db.exec = (text) => sql.unsafe(text);
  db.migrationTransaction = (fn) =>
    sql.begin((tx) => fn({ ...wrap(tx), exec: (text) => tx.unsafe(text) }));
  return db;
}
export async function migrateDatabase(db) {
  return db.migrationTransaction(async (tx) => {
    if (!db.embedded) await tx.run("SELECT pg_advisory_xact_lock(736565)");
    await tx.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    for (const name of (await readdir(migrationsDirectory))
      .filter((n) => /^\d+.*\.sql$/.test(n))
      .sort()) {
      const source = await readFile(new URL(name, migrationsDirectory), "utf8");
      const checksum = createHash("sha256").update(source).digest("hex");
      const existing = await tx.get(
        "SELECT checksum FROM schema_migrations WHERE name=?",
        [name],
      );
      if (existing) {
        if (existing.checksum !== checksum)
          throw new Error(
            `Migration ${name} changed after application. Add a new migration instead.`,
          );
        continue;
      }
      await tx.exec(source);
      await tx.run(
        "INSERT INTO schema_migrations(name,checksum) VALUES (?,?)",
        [name, checksum],
      );
    }
  });
}
export async function verifyDatabase(db) {
  const row = await db.get(
    "SELECT to_regclass('public.profiles') AS profiles, to_regclass('public.schema_migrations') AS migrations",
  );
  if (!row.profiles || !row.migrations)
    throw new Error(
      "Database schema is missing. Run npm run db:migrate before starting the API.",
    );
  for (const name of (await readdir(migrationsDirectory)).filter((n) =>
    /^\d+.*\.sql$/.test(n),
  )) {
    const applied = await db.get(
      "SELECT checksum FROM schema_migrations WHERE name=?",
      [name],
    );
    const checksum = createHash("sha256")
      .update(await readFile(new URL(name, migrationsDirectory)))
      .digest("hex");
    if (!applied || applied.checksum !== checksum)
      throw new Error(
        "Database migrations are out of date. Run npm run db:migrate before starting the API.",
      );
  }
}
