import type { Activity, BookFile, BookRecord, Collection, Format, LibraryData, Progress, Tone } from "./catalog";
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
    size: record.size,
    uri: record.uri,
    importedAt,
    availability: availability as FileAvailability,
  };
}

function parseState(value: unknown, version: 1 | 2): StoredLibrary {
  if (!isRecord(value) || !isRecord(value.data)) {
    throw new LibraryStorageError("Le contenu de la bibliothèque locale est invalide.");
  }
  const data = value.data;
  const readerFontSize = value.readerFontSize === undefined ? EMPTY_LIBRARY.readerFontSize : value.readerFontSize;
  if (!Array.isArray(data.books) || !data.books.every(isBookRecord)) {
    throw new LibraryStorageError("La liste des livres de la bibliothèque est invalide.");
  }
  if (!Array.isArray(data.files)) throw new LibraryStorageError("La liste des fichiers de la bibliothèque est invalide.");
  const files = data.files.map((file) => migrateFile(file, data.books as BookRecord[], version));
  if (
    !Array.isArray(data.progress) ||
    !data.progress.every(
      (item: unknown) =>
        isRecord(item) &&
        isString(item.bookId) &&
        (item.kind === "read" || item.kind === "audio") &&
        isFiniteNumber(item.fraction) &&
        item.fraction >= 0 &&
        item.fraction <= 1 &&
        (item.label === undefined || isString(item.label)) &&
        isFiniteNumber(item.updatedAt),
    )
  ) {
    throw new LibraryStorageError("Les progressions de lecture de la bibliothèque sont invalides.");
  }
  if (
    !Array.isArray(data.collections) ||
    !data.collections.every(
      (item: unknown) =>
        isRecord(item) && isString(item.id) && isString(item.name) && isFiniteNumber(item.createdAt),
    )
  ) {
    throw new LibraryStorageError("Les collections de la bibliothèque sont invalides.");
  }
  const bookIds = new Set((data.books as BookRecord[]).map((book) => book.id));
  const collectionIds = new Set((data.collections as Collection[]).map((collection) => collection.id));
  if (
    new Set(files.map((file) => file.id)).size !== files.length ||
    files.some((file) => !bookIds.has(file.bookId)) ||
    (data.progress as Progress[]).some((item) => !bookIds.has(item.bookId)) ||
    (data.books as BookRecord[]).some((book) => book.collectionIds.some((id) => !collectionIds.has(id)))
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
      books: data.books,
      files,
      progress: data.progress as Progress[],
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
