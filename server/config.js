export function getConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  const siteUrl = new URL(env.SITE_URL || "http://localhost:5173");
  if (
    siteUrl.username ||
    siteUrl.password ||
    siteUrl.pathname !== "/" ||
    siteUrl.search ||
    siteUrl.hash ||
    !["http:", "https:"].includes(siteUrl.protocol)
  )
    throw new Error(
      "SITE_URL must be a plain http(s) origin, such as https://seekqual.vercel.app.",
    );
  if (production && (!env.SITE_URL || siteUrl.protocol !== "https:"))
    throw new Error("Production requires an HTTPS SITE_URL.");
  const trustProxy = env.TRUST_PROXY ? Number(env.TRUST_PROXY) : false;
  if (
    trustProxy !== false &&
    (!Number.isInteger(trustProxy) || trustProxy < 1 || trustProxy > 3)
  )
    throw new Error(
      "TRUST_PROXY must be an explicit hop count between 1 and 3.",
    );
  const supabaseUrl = env.SUPABASE_URL || "";
  const supabaseKey = env.SUPABASE_PUBLISHABLE_KEY || "";
  if (Boolean(supabaseUrl) !== Boolean(supabaseKey))
    throw new Error("Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
  if (
    supabaseUrl &&
    new URL(supabaseUrl).protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(new URL(supabaseUrl).hostname)
  )
    throw new Error("SUPABASE_URL must use HTTPS.");
  if (production && (!env.DATABASE_URL || !supabaseUrl || !supabaseKey))
    throw new Error(
      "Production requires DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. See docs/DEPLOYMENT.md.",
    );
  return {
    production,
    siteUrl: siteUrl.origin,
    trustProxy,
    supabaseUrl,
    supabaseKey,
    databaseUrl: env.DATABASE_URL,
    localDatabasePath: env.LOCAL_DATABASE_PATH || "data/seekquel.postgres",
    port: Number(env.PORT) || 3001,
  };
}
