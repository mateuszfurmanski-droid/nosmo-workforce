// Accept both opaque Worker connections and the signed tokens issued by Agency.
// Never truncate or normalize a credential: its digest must match byte-for-byte.
export function parseWorkerInviteToken(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 8000) return null;
  if (/[^A-Za-z0-9_.-]/.test(value)) return null;
  if (!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?$/.test(value)) return null;
  return value;
}

export function readWorkerInvite(url: URL): { token: string | null; cleanUrl: string | null } {
  const fragment = new URLSearchParams(url.hash.slice(1));
  const keys = ["connect", "inviteToken"];
  const queryTokens = keys.flatMap(key => url.searchParams.getAll(key));
  const fragmentTokens = keys.flatMap(key => fragment.getAll(key));
  const tokens = [...queryTokens, ...fragmentTokens];
  if (tokens.length === 0) return { token: null, cleanUrl: null };

  const clean = new URL(url);
  if (queryTokens.length) {
    for (const key of keys) clean.searchParams.delete(key);
    for (const key of ["inviteId", "agency", "trade", "location"]) clean.searchParams.delete(key);
  }
  if (fragmentTokens.length) {
    for (const key of keys) fragment.delete(key);
    clean.hash = fragment.toString();
  }
  return {
    token: tokens.length === 1 ? parseWorkerInviteToken(tokens[0]) : null,
    cleanUrl: clean.pathname + clean.search + clean.hash,
  };
}
