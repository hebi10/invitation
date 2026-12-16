// The editor API returns Unix seconds. Existing local sessions may use milliseconds.
// Accept only the two timestamp formats so malformed values cannot extend a session.
export function editorSessionExpiryMs(expiresAt: number): number {
  if (!Number.isSafeInteger(expiresAt)) return 0;
  if (expiresAt >= 1_000_000_000 && expiresAt < 10_000_000_000) return expiresAt * 1000;
  if (expiresAt >= 1_000_000_000_000 && expiresAt < 10_000_000_000_000) return expiresAt;
  return 0;
}
