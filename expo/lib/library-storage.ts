import type { Activity, BookFile, BookRecord, Collection, Format, LibraryData, Progress, Tone } from "./catalog";
import { isAudio, isAudioPlaybackRate } from "./catalog";
import type { LanguageChoice } from "./i18n/translate";

export type ReaderTheme = "clair" | "sombre" | "sepia";
export const READER_FONT_SIZES = [90, 100, 112, 125, 140, 160] as const;
export type ReaderFontSize = (typeof READER_FONT_SIZES)[number];
export type Layout = "grid" | "list";
export type FileAvailability = "available" | "missing" | "example";

export type StoredLibrary = {
  data: LibraryData;
  activity: Activity[];
  readerTheme: ReaderTheme;
  readerFontSize: ReaderFontSize;
  language: LanguageChoice;
  layout: Layout;
  welcomed: boolean;
  searches: string[];
};

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export const LIBRARY_STORAGE_KEYS = {
  current: "lectoria.library.v2",
  legacy: "lectoria.library.v1",
  backup: "lectoria.library.backup",
  pending: "lectoria.library.pending",
} as const;

export const EMPTY_LIBRARY: StoredLibrary = {
  data: { books: [], files: [], progress: [], collections: [] },
  activity: [],
  readerTheme: "clair",
  readerFontSize: 112,
  language: "system",
  layout: "grid",
  welcomed: false,
  searches: [],
};

export class LibraryStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LibraryStorageError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNullableString = (value: unknown): value is string | null => value === null || isString(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString);
const isAudioTrackPositions = (value: unknown): value is Record<string, number> =>
  isRecord(value) && Object.values(value).every((position) => isFiniteNumber(position) && position >= 0);
const FORMATS: readonly Format[] = ["EPUB", "PDF", "CBZ", "MP3", "M4A", "M4B", "WAV", "AAC"];
const TONES: readonly Tone[] = ["sun", "tangerine", "teal", "magenta"];
const AVAILABILITY: readonly FileAvailability[] = ["available", "missing", "example"];

function isBookRecord(value: unknown): value is BookRecord {
  if (!isRecord(value)) return false;
  return (
    isString(value.id) &&
    isString(value.title) &&
    isNullableString(value.author) &&
    isNullableString(value.category) &&
    isNullableString(value.description) &&
    isNullableString(value.cover) &&
    TONES.includes(value.tone as Tone) &&
    isFiniteNumber(value.addedAt) &&
    (value.lastOpenedAt === undefined || isFiniteNumber(value.lastOpenedAt)) &&
    isStringArray(value.collectionIds) &&
    (value.sample === undefined || typeof value.sample === "boolean")
  );
}

function normalizeBookRecord(value: unknown): BookRecord | null {
  if (!isRecord(value)) return null;
  let record: Record<string, unknown> = value;
  if (record.audioPlaybackRate !== undefined && !isAudioPlaybackRate(record.audioPlaybackRate)) {
    const { audioPlaybackRate: _invalidRate, ...withoutInvalidRate } = record;
    record = withoutInvalidRate;
  }
  return isBookRecord(record) ? record : null;
}

function migrateFile(value: unknown, books: readonly BookRecord[], version: 1 | 2): BookFile {
  if (!isRecord(value)) throw new LibraryStorageError("Une entrée de fichier de la bibliothèque est invalide.");
  const record = value;
  if (
    !isString(record.id) ||
    !isString(record.bookId) ||
    !FORMATS.includes(record.format as Format) ||
    !isString(record.name) ||
    !isFiniteNumber(record.size) ||
    record.size < 0 ||
    !isNullableString(record.uri)
  ) {
    throw new LibraryStorageError("Les métadonnées d’un fichier de la bibliothèque sont invalides.");
  }
  const parent = books.find((book) => book.id === record.bookId);
  const importedAt = version === 1 ? (parent?.addedAt ?? 0) : record.importedAt;
  const availability =
    version === 1
      ? parent?.sample
        ? "example"
        : record.uri
          ? "available"
          : "missing"
      : record.availability;
  if (
    !isFiniteNumber(importedAt) ||
    !AVAILABILITY.includes(availability as FileAvailability)
  ) {
    throw new LibraryStorageError("L’état de disponibilité d’un fichier est invalide.");
  }
  return {
    id: record.id,
    bookId: record.bookId,
    format: record.format as Format,
    name: record.name,
    ...(isAudio(record.format as Format) && typeof record.chapterTitle === "string" && record.chapterTitle.trim()
      ? { chapterTitle: record.chapterTitle.trim() }
      : {}),
    ...(isAudio(record.format as Format) && Number.isInteger(record.order) && (record.order as number) >= 0
      ? { order: record.order as number }
      : {}),
    ...(isAudio(record.format as Format) && isFiniteNumber(record.durationSeconds) && record.durationSeconds > 0
      ? { durationSeconds: record.durationSeconds }
      : {}),
    size: record.size,
    uri: record.uri,
    importedAt,
    availability: availability as FileAvailability,
  };
}

function migrateProgress(value: unknown): Progress {
  if (
    !isRecord(value) ||
    !isString(value.bookId) ||
    (value.kind !== "read" && value.kind !== "audio") ||
    !isFiniteNumber(value.fraction) ||
    value.fraction < 0 ||
    value.fraction > 1 ||
    (value.label !== undefined && !isString(value.label)) ||
    (value.positionSeconds !== undefined && (!isFiniteNumber(value.positionSeconds) || value.positionSeconds < 0)) ||
    (value.durationSeconds !== undefined && (!isFiniteNumber(value.durationSeconds) || value.durationSeconds <= 0)) ||
    (value.trackPositions !== undefined && (value.kind !== "audio" || !isAudioTrackPositions(value.trackPositions))) ||
    !isFiniteNumber(value.updatedAt)
  ) {
    throw new LibraryStorageError("Les progressions de lecture de la bibliothèque sont invalides.");
  }
  return {
    bookId: value.bookId,
    kind: value.kind,
    fraction: value.fraction,
    ...(typeof value.label === "string" ? { label: value.label } : {}),
    ...(isFiniteNumber(value.positionSeconds) ? { positionSeconds: value.positionSeconds } : {}),
    ...(isFiniteNumber(value.durationSeconds) ? { durationSeconds: value.durationSeconds } : {}),
    ...(value.kind === "audio" && typeof value.trackId === "string" && value.trackId ? { trackId: value.trackId } : {}),
    ...(value.kind === "audio" && isAudioTrackPositions(value.trackPositions)
      ? { trackPositions: value.trackPositions }
      : {}),
    ...(value.kind === "audio" && isFiniteNumber(value.globalPositionSeconds) && value.globalPositionSeconds >= 0
      ? { globalPositionSeconds: value.globalPositionSeconds }
      : {}),
    ...(value.kind === "audio" && isFiniteNumber(value.globalDurationSeconds) && value.globalDurationSeconds > 0
      ? { globalDurationSeconds: value.globalDurationSeconds }
      : {}),
    updatedAt: value.updatedAt,
  };
}

function parseState(value: unknown, version: 1 | 2): StoredLibrary {
  if (!isRecord(value) || !isRecord(value.data)) {
    throw new LibraryStorageError("Le contenu de la bibliothèque locale est invalide.");
  }
  const data = value.data;
  const readerFontSize = value.readerFontSize === undefined ? EMPTY_LIBRARY.readerFontSize : value.readerFontSize;
  if (!Array.isArray(data.books)) {
    throw new LibraryStorageError("La liste des livres de la bibliothèque est invalide.");
  }
  const parsedBooks = data.books.map(normalizeBookRecord);
  if (parsedBooks.some((book) => book === null)) {
    throw new LibraryStorageError("La liste des livres de la bibliothèque est invalide.");
  }
  const books = parsedBooks.filter((book): book is BookRecord => book !== null);
  if (!Array.isArray(data.files)) throw new LibraryStorageError("La liste des fichiers de la bibliothèque est invalide.");
  const files = data.files.map((file) => migrateFile(file, books, version));
  if (!Array.isArray(data.progress)) throw new LibraryStorageError("Les progressions de lecture de la bibliothèque sont invalides.");
  const progress = data.progress.map(migrateProgress);
  if (
    !Array.isArray(data.collections) ||
    !data.collections.every(
      (item: unknown) =>
        isRecord(item) && isString(item.id) && isString(item.name) && isFiniteNumber(item.createdAt),
    )
  ) {
    throw new LibraryStorageError("Les collections de la bibliothèque sont invalides.");
  }
  const bookIds = new Set(books.map((book) => book.id));
  const collectionIds = new Set((data.collections as Collection[]).map((collection) => collection.id));
  if (
    new Set(files.map((file) => file.id)).size !== files.length ||
    files.some((file) => !bookIds.has(file.bookId)) ||
    progress.some((item) => !bookIds.has(item.bookId)) ||
    books.some((book) => book.collectionIds.some((id) => !collectionIds.has(id)))
  ) {
    throw new LibraryStorageError("Les liens entre livres, fichiers et collections sont incohérents.");
  }
  if (
    !Array.isArray(value.activity) ||
    !value.activity.every(
      (item: unknown) =>
        isRecord(item) &&
        isString(item.day) &&
        isFiniteNumber(item.read) &&
        item.read >= 0 &&
        isFiniteNumber(item.listened) &&
        item.listened >= 0,
    )
  ) {
    throw new LibraryStorageError("L’historique d’activité de la bibliothèque est invalide.");
  }
  if (
    (value.readerTheme !== "clair" && value.readerTheme !== "sombre" && value.readerTheme !== "sepia") ||
    !READER_FONT_SIZES.includes(readerFontSize as ReaderFontSize) ||
    (value.language !== "fr" && value.language !== "en" && value.language !== "system") ||
    (value.layout !== "grid" && value.layout !== "list") ||
    typeof value.welcomed !== "boolean" ||
    !isStringArray(value.searches)
  ) {
    throw new LibraryStorageError("Les préférences enregistrées de la bibliothèque sont invalides.");
  }
  return {
    data: {
      books,
      files,
      progress,
      collections: data.collections as Collection[],
    },
    activity: value.activity as Activity[],
    readerTheme: value.readerTheme,
    readerFontSize: readerFontSize as ReaderFontSize,
    language: value.language,
    layout: value.layout,
    welcomed: value.welcomed,
    searches: value.searches,
  };
}

type Parsed = { state: StoredLibrary; migrated: boolean };

function parseRaw(raw: string): Parsed {
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch (cause) {
    throw new LibraryStorageError("La sauvegarde locale n’est pas un JSON lisible.", { cause });
  }
  if (!isRecord(value)) throw new LibraryStorageError("La sauvegarde locale a un format inconnu.");
  if (value.schemaVersion === 2) {
    return { state: parseState(value.state, 2), migrated: false };
  }
  if (value.schemaVersion !== undefined) {
    throw new LibraryStorageError(`Version de sauvegarde non prise en charge : ${String(value.schemaVersion)}.`);
  }
  return { state: parseState(value, 1), migrated: true };
}

function encode(state: StoredLibrary): string {
  parseState(state, 2);
  return JSON.stringify({ schemaVersion: 2, state });
}

export function createLibraryStorage(storage: KeyValueStorage) {
  let lastGoodRaw: string | null = null;

  async function writeRecovered(raw: string) {
    await storage.setItem(LIBRARY_STORAGE_KEYS.pending, raw);
    await storage.setItem(LIBRARY_STORAGE_KEYS.current, raw);
    if ((await storage.getItem(LIBRARY_STORAGE_KEYS.current)) !== raw) {
      throw new LibraryStorageError("La sauvegarde récupérée n’a pas pu être vérifiée.");
    }
    lastGoodRaw = raw;
    await storage.removeItem(LIBRARY_STORAGE_KEYS.pending);
  }

  async function load(): Promise<StoredLibrary> {
    let entries: [string | null, string | null, string | null, string | null];
    try {
      entries = await Promise.all([
        storage.getItem(LIBRARY_STORAGE_KEYS.current),
        storage.getItem(LIBRARY_STORAGE_KEYS.pending),
        storage.getItem(LIBRARY_STORAGE_KEYS.backup),
        storage.getItem(LIBRARY_STORAGE_KEYS.legacy),
      ]) as typeof entries;
    } catch (cause) {
      throw new LibraryStorageError("Impossible de lire la bibliothèque locale. Aucune donnée n’a été effacée.", {
        cause,
      });
    }

    const [currentRaw, pendingRaw, backupRaw, legacyRaw] = entries;
    if (currentRaw) {
      try {
        const parsed = parseRaw(currentRaw);
        const raw = parsed.migrated ? encode(parsed.state) : currentRaw;
        if (parsed.migrated) {
          await storage.setItem(LIBRARY_STORAGE_KEYS.backup, currentRaw);
          await writeRecovered(raw);
        }
        else lastGoodRaw = raw;
        return parsed.state;
      } catch (error) {
        if (error instanceof LibraryStorageError && error.message.startsWith("Impossible de")) throw error;
      }
    }

    for (const recoveryRaw of [pendingRaw, backupRaw, legacyRaw]) {
      if (!recoveryRaw) continue;
      try {
        const parsed = parseRaw(recoveryRaw);
        const raw = parsed.migrated ? encode(parsed.state) : recoveryRaw;
        if (recoveryRaw === legacyRaw && parsed.migrated) {
          await storage.setItem(LIBRARY_STORAGE_KEYS.backup, recoveryRaw);
        }
        await writeRecovered(raw);
        return parsed.state;
      } catch (cause) {
        if (cause instanceof LibraryStorageError && cause.message.startsWith("Impossible de")) throw cause;
      }
    }

    if (currentRaw || pendingRaw || backupRaw || legacyRaw) {
      throw new LibraryStorageError(
        "La bibliothèque locale est illisible. Les sauvegardes originales sont conservées; aucune donnée n’a été effacée.",
      );
    }
    lastGoodRaw = encode(EMPTY_LIBRARY);
    return EMPTY_LIBRARY;
  }

  async function save(state: StoredLibrary): Promise<void> {
    const raw = encode(state);
    try {
      await storage.setItem(LIBRARY_STORAGE_KEYS.backup, lastGoodRaw ?? encode(EMPTY_LIBRARY));
      await storage.setItem(LIBRARY_STORAGE_KEYS.pending, raw);
      await storage.setItem(LIBRARY_STORAGE_KEYS.current, raw);
      if ((await storage.getItem(LIBRARY_STORAGE_KEYS.current)) !== raw) {
        throw new LibraryStorageError("La sauvegarde n’a pas pu être vérifiée.");
      }
      lastGoodRaw = raw;
      await storage.removeItem(LIBRARY_STORAGE_KEYS.pending);
    } catch (cause) {
      throw new LibraryStorageError(
        "Impossible d’enregistrer la bibliothèque. La dernière sauvegarde valide est conservée.",
        { cause },
      );
    }
  }

  return { load, save };
}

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
