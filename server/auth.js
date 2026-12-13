import { createServerClient } from "@supabase/ssr";
import { AppError } from "./ai.js";

export function parseCookies(value = "") {
  return Object.fromEntries(
    value.split(";").flatMap((part) => {
      const separator = part.indexOf("=");
      if (separator < 0) return [];
      try {
        return [
          [
            part.slice(0, separator).trim(),
            decodeURIComponent(part.slice(separator + 1)),
          ],
        ];
      } catch {
        return [];
      }
    }),
  );
}
const missingSession = (error) =>
  error?.name === "AuthSessionMissingError" ||
  [400, 401, 403].includes(error?.status);
function failure(error, fallback) {
  if (!error) return;
  const status =
    error.status === 429
      ? 429
      : error.status >= 500 || !error.status
        ? 503
        : 400;
  const messages = {
    invalid_credentials:
      "The email or password doesn’t match. Please try again.",
    email_not_confirmed:
      "Your account is not ready to sign in. Please contact the site owner.",
    user_already_exists:
      "An account with this email already exists. Try signing in.",
    weak_password: "Choose a stronger password of at least 8 characters.",
    same_password: "Choose a different password from your current one.",
  };
  throw new AppError(
    messages[error.code] ||
      (status === 429
        ? "Too many requests. Please wait before trying again."
        : fallback),
    error.code === "invalid_credentials" ? 401 : status,
  );
}
function identity(data) {
  if (!data?.user || !data?.session?.access_token)
    throw new AppError(
      "Your sign-in session could not be verified. Please sign in again.",
      401,
    );
  let sessionId;
  try {
    sessionId = JSON.parse(
      Buffer.from(
        data.session.access_token.split(".")[1],
        "base64url",
      ).toString(),
    ).session_id;
  } catch {}
  if (!/^[a-f0-9-]{36}$/i.test(sessionId || ""))
    throw new AppError(
      "Your sign-in session could not be verified. Please sign in again.",
      401,
    );
  return { user: data.user, sessionId };
}

export function createSupabaseAuth(config) {
  const configured = Boolean(config.supabaseUrl && config.supabaseKey);
  function client(req, res) {
    if (!configured)
      throw new AppError(
        "Accounts are not connected yet. Configure the Seekquel Supabase project to sign in.",
        503,
      );
    if (req.supabase) return req.supabase;
    req.supabase = createServerClient(config.supabaseUrl, config.supabaseKey, {
      cookieOptions: {
        httpOnly: true,
        secure: config.production,
        sameSite: "lax",
        path: "/",
      },
      cookies: {
        getAll: () =>
          Object.entries(req.cookies || {}).map(([name, value]) => ({
            name,
            value,
          })),
        setAll: (cookies) => {
          for (const { name, value, options } of cookies) {
            req.cookies[name] = value;
            res.cookie(name, value, {
              ...options,
              httpOnly: true,
              secure: config.production,
              sameSite: "lax",
              path: "/",
            });
          }
        },
      },
    });
    return req.supabase;
  }
  async function signIn(req, res, email, password) {
    const { data, error } = await client(req, res).auth.signInWithPassword({
      email,
      password,
    });
    failure(error, "Sign-in is unavailable right now. Please try again.");
    return identity(data);
  }
  async function renewAfterPassword(req, res, email, password) {
    const auth = client(req, res).auth;
    const updated = await auth.updateUser({ password });
    failure(
      updated.error,
      "Your password could not be updated. Please try again.",
    );
    const loggedOut = await auth.signOut({ scope: "global" });
    failure(
      loggedOut.error,
      "Your password changed, but sessions could not be renewed. Please sign in again.",
    );
    return signIn(req, res, email, password);
  }
  return {
    configured,
    async resolve(req, res) {
      if (!configured) return null;
      const auth = client(req, res).auth;
      // getUser verifies identity with Supabase; getSession alone is never trusted.
      const { data, error } = await auth.getUser();
      if (error && missingSession(error)) return null;
      failure(error, "Sign-in verification is unavailable. Please try again.");
      if (!data.user) return null;
      const session = await auth.getSession();
      failure(
        session.error,
        "Your session could not be refreshed. Please sign in again.",
      );
      return identity({ user: data.user, session: session.data.session });
    },
    async signUp(req, res, { name, email, password }) {
      const { data, error } = await client(req, res).auth.signUp({
        email,
        password,
        options: {
          data: { name },
        },
      });
      failure(error, "Your account could not be created. Please try again.");
      if (!data.session) {
        console.error(
          "Supabase signup returned no session. Disable Confirm email in Authentication > Sign In / Providers for Seekquel's password-only signup.",
        );
        throw new AppError(
          "Registration is unavailable right now. Please contact the site owner.",
          503,
        );
      }
      return { identity: identity(data) };
    },
    signIn,
    async signOut(req, res) {
      if (!configured) return;
      const { error } = await client(req, res).auth.signOut({ scope: "local" });
      if (error && !missingSession(error))
        failure(error, "Sign-out is unavailable. Please try again.");
    },
    clearCookies(req, res) {
      for (const name of Object.keys(req.cookies || {}))
        if (name.startsWith("sb-"))
          res.clearCookie(name, {
            httpOnly: true,
            secure: config.production,
            sameSite: "lax",
            path: "/",
          });
    },
    async changePassword(req, res, { email, currentPassword, newPassword }) {
      await signIn(req, res, email, currentPassword);
      return renewAfterPassword(req, res, email, newPassword);
    },
  };
}
