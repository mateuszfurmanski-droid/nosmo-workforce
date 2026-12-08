// Accept both opaque Worker connections and the signed tokens issued by Agency.
// Never truncate or normalize a credential: its digest must match byte-for-byte.
export function parseWorkerInviteToken(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 8000) return null;
  if (/[^A-Za-z0-9_.-]/.test(value)) return null;
  if (!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?$/.test(value)) return null;
  return value;
}

export function workerInviteFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const tokens = [...params.getAll("connect"), ...params.getAll("inviteToken")];
  // Reject ambiguous or duplicate credentials rather than guessing which to use.
  return tokens.length === 1 ? parseWorkerInviteToken(tokens[0]) : null;
}
