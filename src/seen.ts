const TTL_MS = 10 * 60 * 1000;
const seen = new Map<string, number>();

/** True when this message id was scored in the last ten minutes. */
export function alreadySeen(id: string, now = Date.now()): boolean {
  const at = seen.get(id);
  if (at === undefined) return false;
  if (now - at > TTL_MS) {
    seen.delete(id);
    return false;
  }
  return true;
}

export function markSeen(id: string, now = Date.now()): void {
  if (seen.size > 4000) {
    const cutoff = now - TTL_MS;
    for (const [key, at] of seen) {
      if (at < cutoff) seen.delete(key);
    }
  }
  seen.set(id, now);
}

export function clearSeen(): void {
  seen.clear();
}
