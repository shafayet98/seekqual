import { randomBytes } from "node:crypto";

// Only called by the explicit --apply import command. It never reads passwords,
// sends mail, deletes source records, or overwrites rows already in PostgreSQL.
export async function importLegacyData(db, admin, data) {
  for (const profile of data.profiles) {
    const result = await admin.getUserById(profile.id);
    if (result.error && result.error.status !== 404)
      throw new Error("Could not check the Supabase identity.");
    if (result.data?.user) {
      if (result.data.user.email?.toLowerCase() !== profile.email.toLowerCase())
        throw new Error(
          "A Supabase identity conflicts with a local account. Import into a separate empty Seekquel project.",
        );
    } else {
      const created = await admin.createUser({
        id: profile.id,
        email: profile.email,
        password: randomBytes(48).toString("base64url"),
        email_confirm: false,
        user_metadata: { name: profile.name },
      });
      if (created.error || created.data.user?.id !== profile.id)
        throw new Error(
          "Could not import a Supabase identity. Check for an existing account with the same email.",
        );
    }
  }
  await db.transaction(async (tx) => {
    for (const p of data.profiles)
      await tx.run(
        "INSERT INTO profiles(id,email,name,bio,avatar,difficulty,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        [p.id, p.email, p.name, p.bio, p.avatar, p.difficulty, p.created_at],
      );
    for (const p of data.puzzles)
      await tx.run(
        "INSERT INTO puzzles(id,creator_id,title,book,author,description,category,color,cover,difficulty,data,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        [
          p.id,
          p.creator_id,
          p.title,
          p.book,
          p.author,
          p.description,
          p.category,
          p.color,
          p.cover,
          p.difficulty,
          p.data,
          p.published,
          p.created_at,
        ],
      );
    for (const p of data.vocabulary)
      await tx.run(
        "INSERT INTO vocabulary(word,data) VALUES (?,?) ON CONFLICT(word) DO NOTHING",
        [p.word, p.data],
      );
    for (const p of data.saved)
      await tx.run(
        "INSERT INTO saved(user_id,puzzle_id,created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING",
        [p.user_id, p.puzzle_id, p.created_at],
      );
    // Latest active attempt wins when old SQLite data contains concurrent starts.
    for (const p of [...data.attempts].sort(
      (a, b) => b.started_at - a.started_at,
    ))
      await tx.run(
        "INSERT INTO attempts(id,puzzle_id,user_id,owner_key,started_at,completed_at,elapsed_ms,found) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        [
          p.id,
          p.puzzle_id,
          p.user_id,
          p.owner_key,
          p.started_at,
          p.completed_at,
          p.elapsed_ms,
          p.found,
        ],
      );
  });
}
