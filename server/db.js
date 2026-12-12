import { generatePuzzle } from "./puzzle.js";
import { seedPuzzles, definitions } from "./seeds.js";

export async function seedDatabase(db) {
  await db.transaction(async (tx) => {
    for (const [i, p] of seedPuzzles.entries()) {
      if (
        await tx.get(
          "SELECT id FROM puzzles WHERE creator_id IS NULL AND cover=?",
          [p.cover],
        )
      )
        continue;
      const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
      await tx.run(
        "INSERT INTO puzzles(id,title,book,author,description,category,color,cover,difficulty,data,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?) ON CONFLICT(id) DO NOTHING",
        [
          id,
          p.title,
          p.book,
          p.author,
          p.description,
          p.category,
          p.color,
          p.cover,
          p.difficulty,
          JSON.stringify(generatePuzzle(p.words, p.difficulty)),
          Date.now() - (i + 1) * 86400000,
        ],
      );
    }
    for (const [
      word,
      [partOfSpeech, definition, example, pronunciation],
    ] of Object.entries(definitions)) {
      await tx.run(
        "INSERT INTO vocabulary(word,data) VALUES (?,?) ON CONFLICT(word) DO NOTHING",
        [
          word,
          JSON.stringify({
            word,
            partOfSpeech,
            definition,
            example,
            pronunciation,
          }),
        ],
      );
    }
  });
}
export function publicUser(user, privateFields = false) {
  if (!user) return null;
  const size = user.avatar?.length || user.avatar_length;
  return {
    id: user.id,
    name: user.name,
    bio: user.bio || "",
    avatar: size ? `/api/users/${user.id}/avatar?v=${size}` : null,
    createdAt: Number(user.created_at),
    ...(privateFields
      ? { email: user.email, difficulty: user.difficulty }
      : {}),
  };
}
export async function puzzleSummaries(db, rows, userId) {
  if (!rows.length) return [];
  const summaries = await db.all(
    `SELECT p.id, u.name AS creator_name, u.bio AS creator_bio, octet_length(u.avatar) AS avatar_length, u.created_at AS creator_created_at, coalesce(a.plays,0)::int AS plays, a.best,
    EXISTS(SELECT 1 FROM saved s WHERE s.puzzle_id=p.id AND s.user_id=?::uuid) AS saved
    FROM puzzles p LEFT JOIN profiles u ON u.id=p.creator_id
    LEFT JOIN (SELECT puzzle_id,count(*)::int AS plays,min(elapsed_ms) AS best FROM attempts WHERE completed_at IS NOT NULL GROUP BY puzzle_id) a ON a.puzzle_id=p.id
    WHERE p.id IN (${rows.map(() => "?").join(",")})`,
    [userId || null, ...rows.map((p) => p.id)],
  );
  const byId = new Map(summaries.map((row) => [row.id, row]));
  return rows.map((p) => {
    const data = JSON.parse(p.data),
      s = byId.get(p.id);
    const creator = p.creator_id
      ? publicUser({
          id: p.creator_id,
          name: s.creator_name,
          bio: s.creator_bio,
          avatar_length: s.avatar_length,
          created_at: s.creator_created_at,
        })
      : { id: "library", name: "The Seekquel Library", avatar: null };
    return {
      id: p.id,
      title: p.title,
      book: p.book,
      author: p.author,
      description: p.description,
      category: p.category,
      color: p.color,
      cover: p.cover,
      difficulty: p.difficulty,
      published: Boolean(p.published),
      createdAt: Number(p.created_at),
      wordCount: data.words.length,
      size: data.size,
      sourceLanguage: data.sourceLanguage || "en",
      creator,
      plays: s.plays,
      best: s.best,
      saved: s.saved,
      owned: p.creator_id === userId,
      ...(p.my_best != null ? { myBest: Number(p.my_best) } : {}),
    };
  });
}
export async function puzzleSummary(db, p, userId) {
  return (await puzzleSummaries(db, [p], userId))[0];
}
