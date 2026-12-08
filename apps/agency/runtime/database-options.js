// pg connection-string options can override the ssl object. Enforce both.
export function agencyDatabaseOptions(env = process.env) {
  const connectionString = env.DATABASE_URL;
  if (env.NODE_ENV !== "production") return { connectionString };
  if (!connectionString) return { connectionString, ssl: { rejectUnauthorized: true } };
  let url;
  try { url = new URL(connectionString); } catch { throw new Error("NOSMO_DATABASE_URL_INVALID"); }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("NOSMO_DATABASE_URL_INVALID");
  }
  url.searchParams.delete("ssl");
  url.searchParams.set("sslmode", "verify-full");
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true } };
}
