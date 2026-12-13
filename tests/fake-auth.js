import { randomBytes, randomUUID } from "node:crypto";
import { AppError } from "../server/ai.js";

// Explicit test dependency injection. This provider is never imported by server/index.js.
export function createFakeAuth({ confirmation = false } = {}) {
  const users = new Map(),
    sessions = new Map(),
    codes = new Map(),
    signupTokens = new Map();
  const auth = {
    configured: true,
    confirmation,
    recoveryEmails: [],
    confirmationEmails: [],
    users,
    sessions,
    issueCode(email, recovery = false) {
      const code = randomBytes(20).toString("hex");
      codes.set(code, { user: users.get(email), recovery });
      return code;
    },
    issueSignupToken(email) {
      const token = randomBytes(32).toString("hex");
      signupTokens.set(token, users.get(email));
      return token;
    },
    async verifySignup(req, res, tokenHash) {
      const user = signupTokens.get(tokenHash);
      signupTokens.delete(tokenHash);
      if (!user) throw new AppError("This confirmation link has expired or was already used.");
      return signInAs(user, res);
    },
    async resendSignup(req, res, email) {
      auth.confirmationEmails.push(email);
    },
    async resolve(req) {
      return sessions.get(req.cookies.seekquel_session) || null;
    },
    async signUp(req, res, { name, email, password }) {
      if (users.has(email))
        throw new AppError(
          "An account with this email already exists. Try signing in.",
          409,
        );
      const user = {
        id: randomUUID(),
        email,
        user_metadata: { name },
        created_at: new Date().toISOString(),
        password,
      };
      users.set(email, user);
      return auth.confirmation
        ? { requiresEmailConfirmation: true }
        : { identity: signInAs(user, res) };
    },
    async signIn(req, res, email, password) {
      const user = users.get(email);
      if (!user || user.password !== password)
        throw new AppError(
          "The email or password doesn’t match. Please try again.",
          401,
        );
      return signInAs(user, res);
    },
    async signOut(req, res) {
      sessions.delete(req.cookies.seekquel_session);
      res.clearCookie("seekquel_session", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    },
    clearCookies(req, res) {
      res.clearCookie("seekquel_session", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    },
    async changePassword(req, res, { email, currentPassword, newPassword }) {
      const user = users.get(email);
      if (user?.password !== currentPassword)
        throw new AppError("Your current password doesn’t match.", 401);
      return reset(user, newPassword, res);
    },
    async sendRecovery(req, res, email) {
      auth.recoveryEmails.push(email);
    },
    async exchange(req, res, code) {
      const data = codes.get(code);
      codes.delete(code);
      if (!data?.user) throw new AppError("Invalid email link.", 400);
      return { identity: signInAs(data.user, res), recovery: data.recovery };
    },
    async resetPassword(req, res, email, password) {
      return reset(users.get(email), password, res);
    },
  };
  function signInAs(user, res) {
    const token = randomBytes(32).toString("hex");
    const identity = { user, sessionId: randomUUID() };
    sessions.set(token, identity);
    res.cookie("seekquel_session", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 86400000,
    });
    return identity;
  }
  function reset(user, password, res) {
    user.password = password;
    for (const [token, identity] of sessions)
      if (identity.user.id === user.id) sessions.delete(token);
    return signInAs(user, res);
  }
  return auth;
}
