import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { publicUser, puzzleSummary, puzzleSummaries } from "./db.js";
import { parseCookies } from "./auth.js";
import { AppError, readBookPage, normalizeImage, defineWord } from "./ai.js";
import { generatePuzzle, getSelection } from "./puzzle.js";
import { isPageLanguage } from "../shared/languages.js";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const validPassword = (value) =>
  typeof value === "string" && value.length >= 8 && value.length <= 128;
const validEmail = (value) =>
  typeof value === "string" &&
  value.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const route = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function createApp({ db, auth, config }) {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);
  app.use(helmet());
  app.use(express.json({ limit: "32kb" }));
  app.use((req, res, next) => {
    req.body ??= {};
    req.cookies = parseCookies(req.headers.cookie);
    next();
  });
  const cookieOptions = {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
    path: "/",
  };
  const generalLimit = rateLimit({
    windowMs: 60000,
    limit: 240,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "A few too many requests. Please wait a minute." },
  });
  const authLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 25,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      error: "Too many sign-in attempts. Please try again in 15 minutes.",
    },
  });
  const aiLimit = rateLimit({
    windowMs: 3600000,
    limit: 15,
    keyGenerator: (req) => req.user.id,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      error:
        "You’ve reached the hourly page-reading limit. Please try again later.",
    },
  });
  const emailLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      error: "Too many email requests. Please try again in 15 minutes.",
    },
  });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 8 },
  });
  const requireUser = (req, res, next) =>
    req.user
      ? next()
      : res
          .status(401)
          .json({ error: "Sign in to keep your discoveries in one place." });

  async function identify(identity) {
    if (!identity) return null;
    const { user, sessionId } = identity;
    const name =
      typeof user.user_metadata?.name === "string" &&
      user.user_metadata.name.trim().length >= 2
        ? user.user_metadata.name.trim().slice(0, 50)
        : "Reader";
    const profile = await db.get(
      "INSERT INTO profiles(id,email,name,created_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=EXCLUDED.email RETURNING *",
      [user.id, user.email, name, Date.parse(user.created_at) || Date.now()],
    );
    await db.run(
      "INSERT INTO user_sessions(session_id,user_id,created_at) VALUES (?,?,?) ON CONFLICT(session_id) DO NOTHING",
      [sessionId, user.id, Date.now()],
    );
    const session = await db.get(
      "SELECT * FROM user_sessions WHERE session_id=?",
      [sessionId],
    );
    return session && !session.revoked && session.user_id === user.id
      ? profile
      : null;
  }
  async function passwordChanged(req, res, identity) {
    await db.run("UPDATE user_sessions SET revoked=TRUE WHERE user_id=?", [
      req.user.id,
    ]);
    const user = await identify(identity);
    res.clearCookie("seekquel_recovery", cookieOptions);
    res.json({ user: publicUser(user, true), ok: true });
  }
  function ownerKey(req, res) {
    if (req.user) return `user:${req.user.id}`;
    let token = req.cookies.seekquel_guest;
    if (!/^[a-f0-9]{64}$/.test(token || "")) {
      token = randomBytes(32).toString("hex");
      res.cookie("seekquel_guest", token, {
        ...cookieOptions,
        maxAge: 30 * 86400000,
      });
    }
    return `guest:${digest(token)}`;
  }
  function attemptView(a) {
    return {
      id: a.id,
      found: JSON.parse(a.found),
      startedAt: a.started_at,
      completedAt: a.completed_at,
      elapsedMs: a.elapsed_ms ?? Date.now() - a.started_at,
      serverNow: Date.now(),
    };
  }
  async function getPuzzle(req, connection = db) {
    const p = await connection.get("SELECT * FROM puzzles WHERE id=?", [
      req.params.id,
    ]);
    if (!p || (!p.published && p.creator_id !== req.user?.id))
      throw new AppError("This puzzle is private or could not be found.", 404);
    return p;
  }

  app.get(
    "/health",
    route(async (req, res) => {
      await db.get("SELECT 1 AS ok");
      res.set("Cache-Control", "no-store").json({ ok: true });
    }),
  );
  app.use("/api", generalLimit, (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      let allowed = true;
      if (origin) {
        try {
          const url = new URL(origin);
          allowed =
            url.origin === config.siteUrl ||
            (!config.production &&
              ["http:", "https:"].includes(url.protocol) &&
              url.host === req.get("host"));
        } catch {
          allowed = false;
        }
      }
      if (req.get("sec-fetch-site") === "cross-site" || !allowed)
        return res
          .status(403)
          .json({ error: "Please make this request from Seekquel." });
    }
    next();
  });
  app.param("id", (req, res, next, value) =>
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      value,
    )
      ? next()
      : res.status(404).json({ error: "This page could not be found." }),
  );
  app.use(
    "/api",
    route(async (req, res, next) => {
      req.identity = await auth.resolve(req, res);
      req.user = await identify(req.identity);
      if (req.identity && !req.user) auth.clearCookies(req, res);
      next();
    }),
  );
  app.get("/api/config", (req, res) =>
    res.json({
      aiConfigured: Boolean(process.env.OPENAI_API_KEY),
      authConfigured: auth.configured,
    }),
  );
  app.get("/api/auth/me", (req, res) =>
    res.json({ user: publicUser(req.user, true) }),
  );
  app.post(
    "/api/auth/register",
    authLimit,
    route(async (req, res) => {
      const { name, email, password } = req.body;
      if (
        typeof name !== "string" ||
        name.trim().length < 2 ||
        name.trim().length > 50
      )
        throw new AppError("Choose a name between 2 and 50 characters.");
      if (!validEmail(email))
        throw new AppError("Please enter a valid email address.");
      if (!validPassword(password))
        throw new AppError("Use a password between 8 and 128 characters.");
      const result = await auth.signUp(req, res, {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
      if (result.requiresEmailConfirmation)
        return res.status(201).json({
          requiresEmailConfirmation: true,
          message: "Check your inbox to confirm your email, then sign in.",
        });
      const user = await identify(result.identity);
      res.status(201).json({ user: publicUser(user, true) });
    }),
  );
  app.post(
    "/api/auth/resend-confirmation",
    emailLimit,
    route(async (req, res) => {
      if (!validEmail(req.body.email))
        throw new AppError("Please enter a valid email address.");
      await auth.resendSignup(req, res, req.body.email.trim().toLowerCase());
      res.json({
        message:
          "If your email is awaiting confirmation, a new confirmation link is on its way. Open the newest email to continue.",
      });
    }),
  );
  app.post(
    "/api/auth/confirm-email",
    authLimit,
    route(async (req, res) => {
      const { tokenHash } = req.body;
      if (typeof tokenHash !== "string" || !tokenHash || tokenHash.length > 2048)
        throw new AppError(
          "This confirmation link is incomplete. Request a new confirmation email.",
        );
      const identity = await auth.verifySignup(req, res, tokenHash);
      const user = await identify(identity);
      if (!user) throw new AppError("This session is no longer valid.", 401);
      // Confirming email never grants permission to reset a password.
      res.clearCookie("seekquel_recovery", cookieOptions);
      res.json({ user: publicUser(user, true) });
    }),
  );
  app.post(
    "/api/auth/login",
    authLimit,
    route(async (req, res) => {
      const { email, password } = req.body;
      if (
        !validEmail(email) ||
        typeof password !== "string" ||
        password.length > 128
      )
        throw new AppError("Please enter your email and password.");
      const identity = await auth.signIn(
        req,
        res,
        email.trim().toLowerCase(),
        password,
      );
      const user = await identify(identity);
      if (!user)
        throw new AppError(
          "This session has been signed out. Please sign in again.",
          401,
        );
      res.json({ user: publicUser(user, true) });
    }),
  );
  app.post(
    "/api/auth/logout",
    route(async (req, res) => {
      if (req.identity)
        await db.run(
          "UPDATE user_sessions SET revoked=TRUE WHERE session_id=?",
          [req.identity.sessionId],
        );
      await auth.signOut(req, res);
      res.clearCookie("seekquel_recovery", cookieOptions);
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/auth/forgot-password",
    authLimit,
    route(async (req, res) => {
      if (!validEmail(req.body.email))
        throw new AppError("Please enter a valid email address.");
      await auth.sendRecovery(req, res, req.body.email.trim().toLowerCase());
      res.json({
        message:
          "If an account exists for that email, a recovery link is on its way. Open it in this browser.",
      });
    }),
  );
  app.get(
    "/api/auth/callback",
    route(async (req, res) => {
      try {
        if (typeof req.query.code !== "string" || req.query.code.length > 2048)
          throw new AppError("Invalid email link.");
        const result = await auth.exchange(req, res, req.query.code);
        const profile = await identify(result.identity);
        if (!profile) throw new AppError("This session is no longer valid.");
        if (result.recovery) {
          const token = randomBytes(32).toString("hex");
          await db.run("DELETE FROM password_recoveries WHERE expires_at<?", [
            Date.now(),
          ]);
          await db.run(
            "INSERT INTO password_recoveries(token_hash,user_id,expires_at) VALUES (?,?,?)",
            [digest(token), profile.id, Date.now() + 15 * 60000],
          );
          res.cookie("seekquel_recovery", token, {
            ...cookieOptions,
            maxAge: 15 * 60000,
          });
        }
        res.redirect(
          `${config.siteUrl}${result.recovery ? "/reset-password" : "/?confirmed=1"}`,
        );
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        const recovery = req.query.next === "/reset-password";
        res.redirect(
          `${config.siteUrl}/auth/result?error=link${recovery ? "&flow=recovery" : ""}`,
        );
      }
    }),
  );
  app.get(
    "/api/auth/recovery",
    requireUser,
    route(async (req, res) => {
      const token = req.cookies.seekquel_recovery;
      const grant =
        token &&
        (await db.get(
          "SELECT user_id FROM password_recoveries WHERE token_hash=? AND user_id=? AND expires_at>?",
          [digest(token), req.user.id, Date.now()],
        ));
      res.json({ valid: Boolean(grant) });
    }),
  );
  app.post(
    "/api/auth/reset-password",
    requireUser,
    authLimit,
    route(async (req, res) => {
      if (!validPassword(req.body.newPassword))
        throw new AppError("Use a password between 8 and 128 characters.");
      const token = req.cookies.seekquel_recovery;
      const grant =
        token &&
        (await db.get(
          "DELETE FROM password_recoveries WHERE token_hash=? AND user_id=? AND expires_at>? RETURNING *",
          [digest(token), req.user.id, Date.now()],
        ));
      if (!grant)
        throw new AppError(
          "This recovery link has expired or was already used. Request a new one.",
          403,
        );
      try {
        const identity = await auth.resetPassword(
          req,
          res,
          req.user.email,
          req.body.newPassword,
        );
        await passwordChanged(req, res, identity);
      } catch (error) {
        await db.run(
          "INSERT INTO password_recoveries(token_hash,user_id,expires_at) VALUES (?,?,?) ON CONFLICT DO NOTHING",
          [grant.token_hash, grant.user_id, grant.expires_at],
        );
        throw error;
      }
    }),
  );
  app.patch(
    "/api/profile",
    requireUser,
    route(async (req, res) => {
      const { name, bio, difficulty } = req.body;
      if (
        typeof name !== "string" ||
        name.trim().length < 2 ||
        name.trim().length > 50 ||
        typeof bio !== "string" ||
        bio.length > 300 ||
        !["easy", "medium", "hard"].includes(difficulty)
      )
        throw new AppError(
          "Use a name of 2–50 characters, a biography under 300 characters, and a valid difficulty.",
        );
      const user = await db.get(
        "UPDATE profiles SET name=?,bio=?,difficulty=? WHERE id=? RETURNING *",
        [name.trim(), bio.trim(), difficulty, req.user.id],
      );
      res.json({ user: publicUser(user, true) });
    }),
  );
  app.post(
    "/api/profile/avatar",
    requireUser,
    upload.single("image"),
    route(async (req, res) => {
      if (!req.file) throw new AppError("Choose a profile picture.");
      const avatar = await normalizeImage(req.file.buffer, true);
      const profile = await db.get(
        "UPDATE profiles SET avatar=? WHERE id=? RETURNING *",
        [avatar, req.user.id],
      );
      const user = publicUser(profile, true);
      user.avatar += `&t=${Date.now()}`;
      res.json({ user });
    }),
  );
  app.post(
    "/api/profile/password",
    requireUser,
    authLimit,
    route(async (req, res) => {
      const { currentPassword, newPassword } = req.body;
      if (
        typeof currentPassword !== "string" ||
        currentPassword.length > 128 ||
        !validPassword(newPassword)
      )
        throw new AppError(
          "Enter your current password and a new password of 8–128 characters.",
        );
      const identity = await auth.changePassword(req, res, {
        email: req.user.email,
        currentPassword,
        newPassword,
      });
      await passwordChanged(req, res, identity);
    }),
  );
  app.get(
    "/api/users/:id/avatar",
    route(async (req, res) => {
      const p = await db.get("SELECT avatar FROM profiles WHERE id=?", [
        req.params.id,
      ]);
      if (!p?.avatar) return res.status(404).end();
      res.type("image/jpeg").send(Buffer.from(p.avatar));
    }),
  );
  app.get(
    "/api/users/:id",
    route(async (req, res) => {
      const user = await db.get("SELECT * FROM profiles WHERE id=?", [
        req.params.id,
      ]);
      if (!user) throw new AppError("This reader could not be found.", 404);
      const rows = await db.all(
        `SELECT * FROM puzzles WHERE creator_id=? ${req.user?.id === user.id ? "" : "AND published=1"} ORDER BY created_at DESC`,
        [user.id],
      );
      const stats = await db.get(
        "SELECT count(*)::int AS completed, coalesce(sum(jsonb_array_length(puzzles.data::jsonb->'words')),0)::int AS words FROM attempts JOIN puzzles ON puzzles.id=attempts.puzzle_id WHERE user_id=? AND completed_at IS NOT NULL",
        [user.id],
      );
      res.json({
        user: publicUser(user),
        puzzles: await puzzleSummaries(db, rows, req.user?.id),
        stats,
      });
    }),
  );
  app.get(
    "/api/library",
    requireUser,
    route(async (req, res) => {
      const args = [req.user.id, req.user.id];
      const [saved, created, completed] = await Promise.all([
        db.all(
          "SELECT p.* FROM puzzles p JOIN saved s ON s.puzzle_id=p.id WHERE s.user_id=? AND (p.published=1 OR p.creator_id=?) ORDER BY s.created_at DESC",
          args,
        ),
        db.all(
          "SELECT * FROM puzzles WHERE creator_id=? ORDER BY created_at DESC",
          [req.user.id],
        ),
        db.all(
          "SELECT p.*,min(a.elapsed_ms) AS my_best FROM puzzles p JOIN attempts a ON p.id=a.puzzle_id WHERE a.user_id=? AND a.completed_at IS NOT NULL AND (p.published=1 OR p.creator_id=?) GROUP BY p.id ORDER BY max(a.completed_at) DESC",
          args,
        ),
      ]);
      const lists = await Promise.all(
        [saved, created, completed].map((rows) =>
          puzzleSummaries(db, rows, req.user.id),
        ),
      );
      res.json({ saved: lists[0], created: lists[1], completed: lists[2] });
    }),
  );
  app.get(
    "/api/puzzles",
    route(async (req, res) => {
      const rows = await db.all(
        "SELECT * FROM puzzles WHERE published=1 ORDER BY created_at DESC LIMIT 200",
      );
      const stats = await db.get(
        "SELECT (SELECT count(*)::int FROM puzzles WHERE published=1) AS puzzles,(SELECT count(*)::int FROM profiles) AS readers,(SELECT count(*)::int FROM attempts JOIN puzzles ON puzzles.id=attempts.puzzle_id WHERE completed_at IS NOT NULL AND published=1) AS completed",
      );
      res.json({
        puzzles: await puzzleSummaries(db, rows, req.user?.id),
        stats,
      });
    }),
  );
  app.get(
    "/api/puzzles/:id",
    route(async (req, res) => {
      const p = await getPuzzle(req),
        data = JSON.parse(p.data);
      res.json({
        ...(await puzzleSummary(db, p, req.user?.id)),
        grid: data.grid,
        words: data.words,
      });
    }),
  );
  app.post(
    "/api/puzzles",
    requireUser,
    aiLimit,
    upload.single("image"),
    route(async (req, res) => {
      if (!req.file) throw new AppError("Choose a clear photo of a book page.");
      const difficulty = req.body.difficulty || req.user.difficulty,
        language = req.body.language ?? "en";
      if (!["easy", "medium", "hard"].includes(difficulty))
        throw new AppError("Choose a valid difficulty.");
      if (!isPageLanguage(language))
        throw new AppError(
          "Choose English, Bengali, Indonesian, French, or Spanish.",
        );
      const result = await readBookPage(req.file.buffer, language);
      const data = generatePuzzle(
        result.words.map((w) => w.word),
        difficulty,
      );
      data.sourceLanguage = language;
      const id = randomUUID(),
        title =
          typeof req.body.title === "string" && req.body.title.trim()
            ? req.body.title.trim().slice(0, 80)
            : result.title.slice(0, 80);
      await db.transaction(async (tx) => {
        await tx.run(
          "INSERT INTO puzzles(id,creator_id,title,book,author,description,category,color,cover,difficulty,data,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?)",
          [
            id,
            req.user.id,
            title,
            result.book.slice(0, 120),
            result.author.slice(0, 100),
            result.description.slice(0, 300),
            result.category,
            ["sage", "peach", "lavender", "butter", "sky"][
              Math.floor(Math.random() * 5)
            ],
            "original",
            difficulty,
            JSON.stringify(data),
            Date.now(),
          ],
        );
        for (const word of result.words)
          await tx.run(
            "INSERT INTO vocabulary(word,data) VALUES (?,?) ON CONFLICT(word) DO NOTHING",
            [word.word, JSON.stringify(word)],
          );
        await tx.run(
          "INSERT INTO saved(user_id,puzzle_id,created_at) VALUES (?,?,?)",
          [req.user.id, id, Date.now()],
        );
      });
      res.status(201).json({ id });
    }),
  );
  app.patch(
    "/api/puzzles/:id",
    requireUser,
    route(async (req, res) => {
      const p = await getPuzzle(req);
      if (p.creator_id !== req.user.id)
        throw new AppError("Only the creator can edit this puzzle.", 403);
      const title = req.body.title ?? p.title;
      if (
        typeof title !== "string" ||
        !title.trim() ||
        title.length > 80 ||
        (req.body.published !== undefined &&
          typeof req.body.published !== "boolean")
      )
        throw new AppError(
          "Enter a title under 80 characters and a valid visibility.",
        );
      const updated = await db.get(
        "UPDATE puzzles SET title=?,published=? WHERE id=? RETURNING *",
        [
          title.trim(),
          req.body.published === undefined
            ? p.published
            : Number(req.body.published),
          p.id,
        ],
      );
      res.json(await puzzleSummary(db, updated, req.user.id));
    }),
  );
  app.post(
    "/api/puzzles/:id/save",
    requireUser,
    route(async (req, res) => {
      const p = await getPuzzle(req);
      const saved = await db.transaction(async (tx) => {
        await tx.get("SELECT id FROM puzzles WHERE id=? FOR UPDATE", [p.id]);
        const existing = await tx.get(
          "SELECT 1 FROM saved WHERE user_id=? AND puzzle_id=?",
          [req.user.id, p.id],
        );
        if (existing)
          await tx.run("DELETE FROM saved WHERE user_id=? AND puzzle_id=?", [
            req.user.id,
            p.id,
          ]);
        else
          await tx.run(
            "INSERT INTO saved(user_id,puzzle_id,created_at) VALUES (?,?,?)",
            [req.user.id, p.id, Date.now()],
          );
        return !existing;
      });
      res.json({ saved });
    }),
  );
  app.post(
    "/api/puzzles/:id/attempts",
    route(async (req, res) => {
      const p = await getPuzzle(req),
        key = ownerKey(req, res);
      const attempt = await db.get(
        "INSERT INTO attempts(id,puzzle_id,user_id,owner_key,started_at) VALUES (?,?,?,?,?) ON CONFLICT(owner_key,puzzle_id) WHERE completed_at IS NULL DO UPDATE SET owner_key=EXCLUDED.owner_key RETURNING *",
        [randomUUID(), p.id, req.user?.id || null, key, Date.now()],
      );
      res.json(attemptView(attempt));
    }),
  );
  app.post(
    "/api/puzzles/:id/attempts/:attemptId/words",
    route(async (req, res) => {
      const p = await getPuzzle(req),
        key = ownerKey(req, res);
      if (!/^[a-f0-9-]{36}$/i.test(req.params.attemptId))
        throw new AppError("This play session could not be found.", 404);
      const response = await db.transaction(async (tx) => {
        const attempt = await tx.get(
          "SELECT * FROM attempts WHERE id=? AND puzzle_id=? AND owner_key=? FOR UPDATE",
          [req.params.attemptId, p.id, key],
        );
        if (!attempt)
          throw new AppError(
            "This play session could not be found. Reload the page to begin.",
            404,
          );
        if (attempt.completed_at)
          return { ...attemptView(attempt), alreadyComplete: true };
        const data = JSON.parse(p.data),
          selection = getSelection(data.grid, req.body.start, req.body.end);
        if (!selection)
          throw new AppError("Choose a straight line of letters.");
        const word = data.words.includes(selection.word)
          ? selection.word
          : selection.word.split("").reverse().join("");
        if (!data.words.includes(word))
          throw new AppError(
            "That’s not one of the hidden words. Keep looking!",
            422,
          );
        const found = JSON.parse(attempt.found);
        if (found[word])
          return { ...attemptView(attempt), word, alreadyFound: true };
        found[word] = selection.cells;
        const complete = Object.keys(found).length === data.words.length,
          now = Date.now();
        const updated = await tx.get(
          "UPDATE attempts SET found=?,completed_at=?,elapsed_ms=? WHERE id=? RETURNING *",
          [
            JSON.stringify(found),
            complete ? now : null,
            complete ? Math.max(0, now - attempt.started_at) : null,
            attempt.id,
          ],
        );
        return { ...attemptView(updated), word };
      });
      res.json(response);
    }),
  );
  app.get(
    "/api/puzzles/:id/leaderboard",
    route(async (req, res) => {
      const p = await getPuzzle(req);
      if (!p.published) return res.json({ entries: [] });
      const entries = await db.all(
        'SELECT u.id AS "userId",u.name,min(a.elapsed_ms) AS time FROM attempts a JOIN profiles u ON u.id=a.user_id WHERE puzzle_id=? AND completed_at IS NOT NULL GROUP BY u.id ORDER BY time ASC LIMIT 20',
        [p.id],
      );
      res.json({
        entries: entries.map((e) => ({ ...e, time: Number(e.time) })),
      });
    }),
  );
  app.get(
    "/api/words/:word",
    route(async (req, res) => {
      const word = req.params.word.toLowerCase();
      if (!/^[a-z]{4,12}$/.test(word))
        throw new AppError("Choose a word from a puzzle.");
      const cached = await db.get("SELECT data FROM vocabulary WHERE word=?", [
        word,
      ]);
      if (cached) return res.json(JSON.parse(cached.data));
      const available = await db.get(
        "SELECT id FROM puzzles WHERE (published=1 OR creator_id=?::uuid) AND (data::jsonb->'words') @> ?::jsonb LIMIT 1",
        [req.user?.id || null, JSON.stringify([word.toUpperCase()])],
      );
      if (!available)
        throw new AppError("This word could not be found in the library.", 404);
      const data = await defineWord(word);
      await db.run(
        "INSERT INTO vocabulary(word,data) VALUES (?,?) ON CONFLICT(word) DO NOTHING",
        [word, JSON.stringify(data)],
      );
      res.json(data);
    }),
  );
  app.use((req, res) =>
    res.status(404).json({ error: "That page could not be found." }),
  );
  app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError)
      return res.status(400).json({
        error:
          error.code === "LIMIT_FILE_SIZE"
            ? "This image is too large. Choose a photo under 10 MB."
            : "Please upload one JPG, PNG, or WebP image.",
      });
    if (error.type === "entity.too.large")
      return res.status(413).json({ error: "This request is too large." });
    if (!(error instanceof AppError))
      console.error("API request failed:", error.code || error.name); // Never log SQL parameters, tokens, or connection strings.
    res.status(error.status || 500).json({
      error:
        error instanceof AppError
          ? error.message
          : "Something went wrong. Please try again.",
    });
  });
  return app;
}
