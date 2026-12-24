// How the saved library is read back. Pure (text in, data out), so it can be tested with `bun test`.

export type Recovered<T> = { status: "empty" } | { status: "ok"; value: T; from: "main" | "backup" } | { status: "failed" };

function parse<T>(raw: string | null, valid: (value: unknown) => value is T): T | undefined {
  if (!raw) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return valid(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Chooses what to open: the saved library, else its last good copy. "empty" only when nothing was ever saved;
 * "failed" when something was saved but neither copy can be read, so the caller must not overwrite it.
 */
export function recover<T>(main: string | null, backup: string | null, valid: (value: unknown) => value is T): Recovered<T> {
  if (!main && !backup) return { status: "empty" };
  const fromMain = parse(main, valid);
  if (fromMain) return { status: "ok", value: fromMain, from: "main" };
  const fromBackup = parse(backup, valid);
  if (fromBackup) return { status: "ok", value: fromBackup, from: "backup" };
  return { status: "failed" };
}

/** A saved library has at least its four registers as lists. */
export function looksLikeLibrary(value: unknown): value is { data: { books: unknown[]; files: unknown[]; progress: unknown[]; collections: unknown[] } } {
  const data = (value as { data?: Record<string, unknown> } | null)?.data;
  return !!data && ["books", "files", "progress", "collections"].every((k) => Array.isArray(data[k]));
}
