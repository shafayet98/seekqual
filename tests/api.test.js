import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { request, cookieFrom, multipart } from "./request.js";
process.env.NODE_ENV = "test";
process.env.OPENAI_API_KEY = "test-key-never-sent";
const { app } = await import("./harness.js");
const { db } = await import("./harness.js");
const prose =
  "The curious reader walked through the garden with a notebook in her pocket. The morning sunshine touched every blossom on the branch. She could hear a robin singing as the spring breeze passed through the trees. There was a secret hidden in the earth, beneath the roots of an ancient tree, and she had come to discover it. The adventure was beginning and she felt a sense of wonder as she looked around the quiet garden.";
const words = [
  "curious",
  "reader",
  "garden",
  "notebook",
  "pocket",
  "morning",
  "sunshine",
  "blossom",
  "branch",
  "robin",
];
let aiResponse = {
  isBookPage: true,
  detectedLanguage: "en",
  legible: true,
  containsMath: false,
  reason: "",
  extractedText: prose,
  englishText: prose,
  title: "Garden discoveries",
  book: "From your bookshelf",
  author: "",
  description: "A curious journey through a garden.",
  category: "Nature",
  words: words.map((word) => ({
    word,
    partOfSpeech: "noun",
    definition: `Definition of ${word}.`,
    example: `The reader found the word ${word}.`,
    pronunciation: word,
  })),
};
let aiCalls = 0;
const actualFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(options.headers.Authorization, "Bearer test-key-never-sent");
  const input = JSON.parse(options.body);
  assert.equal(input.store, false);
  aiCalls++;
  return {
    ok: true,
    json: async () => ({
      status: "completed",
      output: [
        {
          content: [
            {
              type: "output_text",
              text: JSON.stringify(aiResponse),
            },
          ],
        },
      ],
    }),
  };
};
test.after(() => {
  globalThis.fetch = actualFetch;
  db.close();
});
test("accounts, scanning validation, private/public access, word verification, saved library, and leaderboards", async () => {
  const publicFeed = await request(app, "GET", "/api/puzzles");
  assert.equal(publicFeed.status, 200);
  assert.equal(publicFeed.json.puzzles.length, 6);
  assert(!("grid" in publicFeed.json.puzzles[0]));
  assert.equal((await request(app, "GET", "/api/library")).status, 401);
  const invalidSignup = await request(app, "POST", "/api/auth/register", {
    body: {
      name: "A",
      email: "bad",
      password: "tiny",
    },
  });
  assert.equal(invalidSignup.status, 400);
  const register = await request(app, "POST", "/api/auth/register", {
    body: {
      name: "Curious Reader",
      email: "reader@example.com",
      password: "a-strong-password",
    },
  });
  assert.equal(register.status, 201, JSON.stringify(register.json));
  const cookie = cookieFrom(register),
    userId = register.json.user.id;
  assert(!register.json.user.password);
  assert.match(register.headers["set-cookie"][0], /HttpOnly/);
  assert.match(register.headers["set-cookie"][0], /SameSite=Lax/);
  assert.equal(
    (
      await request(app, "POST", "/api/auth/register", {
        body: {
          name: "Another Reader",
          email: "READER@example.com",
          password: "a-strong-password",
        },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/login", {
        body: {
          email: "reader@example.com",
          password: "incorrect",
        },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/logout", {
        cookie,
        headers: {
          origin: "https://untrusted.test",
        },
      })
    ).status,
    403,
  );
  const image = await sharp({
    create: {
      width: 600,
      height: 800,
      channels: 3,
      background: "#fff",
    },
  })
    .jpeg()
    .toBuffer();
  const form = await multipart(
    {
      difficulty: "medium",
    },
    image,
  );
  assert.equal((await request(app, "POST", "/api/puzzles", form)).status, 401);
  const tiny = await sharp({
    create: {
      width: 100,
      height: 100,
      channels: 3,
      background: "#fff",
    },
  })
    .jpeg()
    .toBuffer();
  assert.equal(
    (
      await request(app, "POST", "/api/puzzles", {
        ...(await multipart({}, tiny)),
        cookie,
      })
    ).status,
    422,
  );
  assert.equal(aiCalls, 0);
  assert.equal(
    (
      await request(app, "POST", "/api/puzzles", {
        ...(await multipart({}, Buffer.from("not an image"))),
        cookie,
      })
    ).status,
    422,
  );
  const validResponse = structuredClone(aiResponse);
  for (const [field, value] of [
    ["isBookPage", false],
    ["detectedLanguage", "fr"],
    ["legible", false],
    ["containsMath", true],
  ]) {
    aiResponse = {
      ...validResponse,
      [field]: value,
      reason: "Please try a clear English book page.",
    };
    const rejected = await request(app, "POST", "/api/puzzles", {
      ...form,
      cookie,
    });
    assert.equal(
      rejected.status,
      422,
      `${field}: ${JSON.stringify(rejected.json)}`,
    );
  }
  aiResponse = {
    ...validResponse,
    words: validResponse.words.map((w) => ({
      ...w,
      word: "invented",
    })),
  };
  assert.equal(
    (
      await request(app, "POST", "/api/puzzles", {
        ...form,
        cookie,
      })
    ).status,
    422,
  );
  aiResponse = validResponse;
  const created = await request(app, "POST", "/api/puzzles", {
    ...form,
    cookie,
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const id = created.json.id;
  const stored = await db.prepare("SELECT * FROM puzzles WHERE id=?").get(id);
  assert(
    !JSON.stringify(stored).includes(prose),
    "Full source passage must not be stored",
  );
  assert.equal((await request(app, "GET", `/api/puzzles/${id}`)).status, 404);
  const privatePuzzle = await request(app, "GET", `/api/puzzles/${id}`, {
    cookie,
  });
  assert.equal(privatePuzzle.status, 200);
  assert.equal(privatePuzzle.json.published, false);
  assert.equal(privatePuzzle.json.saved, true);
  assert(!("placements" in privatePuzzle.json));
  assert.equal(
    (await request(app, "GET", `/api/users/${userId}`)).json.puzzles.length,
    0,
  );
  const library = await request(app, "GET", "/api/library", {
    cookie,
  });
  assert.equal(library.json.created.length, 1);
  assert.equal(library.json.saved.length, 1);
  const published = await request(app, "PATCH", `/api/puzzles/${id}`, {
    cookie,
    body: {
      published: true,
    },
  });
  assert.equal(published.json.published, true);
  assert.equal((await request(app, "GET", `/api/puzzles/${id}`)).status, 200);
  const publicProfile = await request(app, "GET", `/api/users/${userId}`);
  assert.equal(publicProfile.json.puzzles.length, 1);
  assert(!publicProfile.json.user.email);
  assert(!publicProfile.json.user.password);
  const other = await request(app, "POST", "/api/auth/register", {
    body: {
      name: "Another Reader",
      email: "another@example.com",
      password: "a-strong-password",
    },
  });
  const otherCookie = cookieFrom(other);
  assert.equal(
    (
      await request(app, "PATCH", `/api/puzzles/${id}`, {
        cookie: otherCookie,
        body: {
          published: false,
        },
      })
    ).status,
    403,
  );
  const started = await request(app, "POST", `/api/puzzles/${id}/attempts`, {
    cookie,
  });
  assert.equal(started.status, 200);
  const attemptId = started.json.id;
  const resumed = await request(app, "POST", `/api/puzzles/${id}/attempts`, {
    cookie,
  });
  assert.equal(resumed.json.id, attemptId);
  const puzzle = JSON.parse(stored.data);
  const firstCells = puzzle.placements[puzzle.words[0]];
  assert.equal(
    (
      await request(
        app,
        "POST",
        `/api/puzzles/${id}/attempts/${attemptId}/words`,
        {
          cookie: otherCookie,
          body: {
            start: firstCells[0],
            end: firstCells.at(-1),
          },
        },
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await request(
        app,
        "POST",
        `/api/puzzles/${id}/attempts/${attemptId}/words`,
        {
          cookie,
          body: {
            start: [0, 0],
            end: [1, 2],
          },
        },
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        app,
        "POST",
        `/api/puzzles/${id}/attempts/${attemptId}/words`,
        {
          cookie,
          body: {
            start: [0, 0],
            end: [0, 0],
          },
        },
      )
    ).status,
    422,
  );
  await db
    .prepare("UPDATE attempts SET started_at=? WHERE id=?")
    .run(Date.now() - 30000, attemptId);
  let result;
  for (const word of puzzle.words) {
    const cells = puzzle.placements[word];
    result = await request(
      app,
      "POST",
      `/api/puzzles/${id}/attempts/${attemptId}/words`,
      {
        cookie,
        body: {
          start: cells.at(-1),
          end: cells[0],
          elapsedMs: 1,
        },
      },
    );
    assert.equal(result.status, 200, JSON.stringify(result.json));
    assert.equal(result.json.word, word);
  }
  assert(result.json.completedAt);
  assert(
    result.json.elapsedMs >= 30000,
    "Completion time must come from the server",
  );
  assert.equal(Object.keys(result.json.found).length, puzzle.words.length);
  const leaderboard = await request(
    app,
    "GET",
    `/api/puzzles/${id}/leaderboard`,
  );
  assert.equal(leaderboard.json.entries.length, 1);
  assert.equal(leaderboard.json.entries[0].name, "Curious Reader");
  const finishedLibrary = await request(app, "GET", "/api/library", {
    cookie,
  });
  assert.equal(
    finishedLibrary.status,
    200,
    JSON.stringify(finishedLibrary.json),
  );
  assert.equal(finishedLibrary.json.completed.length, 1);
  const profile = await request(app, "GET", `/api/users/${userId}`, {
    cookie,
  });
  assert.equal(profile.status, 200, JSON.stringify(profile.json));
  assert.equal(profile.json.stats.completed, 1);
  assert.equal(profile.json.stats.words, puzzle.words.length);
  assert.equal(
    (await request(app, "GET", "/api/words/curious")).json.definition,
    "Eager to know or learn something.",
  );
  assert.equal(
    (
      await request(app, "POST", `/api/puzzles/${id}/save`, {
        cookie,
      })
    ).json.saved,
    false,
  );
  const settings = await request(app, "PATCH", "/api/profile", {
    cookie,
    body: {
      name: "The Garden Reader",
      bio: "Always curious.",
      difficulty: "hard",
    },
  });
  assert.equal(settings.json.user.difficulty, "hard");
  const avatar = await request(app, "POST", "/api/profile/avatar", {
    ...(await multipart({}, image)),
    cookie,
  });
  assert.equal(avatar.status, 200, JSON.stringify(avatar.json));
  const avatarImage = await request(app, "GET", `/api/users/${userId}/avatar`);
  assert.equal(avatarImage.headers["content-type"], "image/jpeg");
  assert((await sharp(avatarImage.body).metadata()).width === 256);
  const guest = await request(app, "POST", `/api/puzzles/${id}/attempts`);
  assert.equal(guest.status, 200);
  assert.match(cookieFrom(guest), /seekquel_guest=/);
  assert.equal(
    (
      await request(app, "POST", `/api/puzzles/${id}/attempts`, {
        cookie: cookieFrom(guest),
      })
    ).json.id,
    guest.json.id,
  );
  const password = await request(app, "POST", "/api/profile/password", {
    cookie,
    body: {
      currentPassword: "a-strong-password",
      newPassword: "my-new-password",
    },
  });
  assert.equal(password.status, 200);
  assert.equal(
    (
      await request(app, "GET", "/api/auth/me", {
        cookie,
      })
    ).json.user,
    null,
    "Old sessions must be revoked after a password change",
  );
  const newCookie = cookieFrom(password);
  assert(
    (
      await request(app, "GET", "/api/auth/me", {
        cookie: newCookie,
      })
    ).json.user,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/login", {
        body: {
          email: "reader@example.com",
          password: "a-strong-password",
        },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/login", {
        body: {
          email: "reader@example.com",
          password: "my-new-password",
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(app, "POST", "/api/auth/logout", {
        cookie: newCookie,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(app, "GET", "/api/auth/me", {
        cookie: newCookie,
      })
    ).json.user,
    null,
  );
});
test("unconfigured OpenAI responds with an actionable error rather than a simulated puzzle", async () => {
  const signup = await request(app, "POST", "/api/auth/register", {
    body: {
      name: "Offline Reader",
      email: "offline@example.com",
      password: "offline-password",
    },
  });
  const savedKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    assert.equal(
      (await request(app, "GET", "/api/config")).json.aiConfigured,
      false,
    );
    const image = await sharp({
      create: {
        width: 500,
        height: 700,
        channels: 3,
        background: "#fff",
      },
    })
      .jpeg()
      .toBuffer();
    const result = await request(app, "POST", "/api/puzzles", {
      ...(await multipart({}, image)),
      cookie: cookieFrom(signup),
    });
    assert.equal(result.status, 503);
    assert.match(result.json.error, /OPENAI_API_KEY/);
  } finally {
    process.env.OPENAI_API_KEY = savedKey;
  }
});
