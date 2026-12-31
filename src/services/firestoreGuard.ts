/**
 * Central Firestore telemetry, anti-loop guards, and in-flight click locks.
 * In development (`import.meta.env.DEV`), logs every Firestore Read / Write
 * with `console.count` so any runaway listener or loop is immediately visible in DevTools.
 */

const IS_DEV = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);

export function logFirestoreRead(source: string, docCount = 1): void {
  if (!IS_DEV) return;
  console.count('Firestore Read');
  if (docCount > 1) {
    console.debug(`[Firestore Read] ${source} (${docCount} docs)`);
  } else {
    console.debug(`[Firestore Read] ${source}`);
  }
}

export function logFirestoreWrite(source: string): void {
  if (!IS_DEV) return;
  console.count('Firestore Write');
  console.debug(`[Firestore Write] ${source}`);
}

/**
 * Returns true if the Firestore error should NEVER be retried automatically
 * (e.g. daily quota exhausted or security rules permission denied).
 */
export function isNonRetryableFirestoreError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  return (
    code === 'resource-exhausted' ||
    code === 'permission-denied' ||
    code === 'invalid-argument' ||
    code === 'unauthenticated'
  );
}

/**
 * Simple shallow-JSON diff guard so identical payloads are never written twice.
 */
export function stableSerialize(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}
