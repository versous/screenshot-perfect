import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { useSyncExternalStore } from "react";

import type { AudioPlaybackRate, Book, BookFile, BookRecord, Format, LibraryData, Progress, Tone } from "./catalog";
import { applyAudioChapterChanges } from "./audio-chapters";
import { collectionNameFree, isAudio, isAudioPlaybackRate, joinBooks, kindsOf, normalizeAudioPlaybackRate, rememberSearch, TONES, withAudioProgress, withAudioTrackLayout, withFinished, withReadProgress, withRenamedCollection } from "./catalog";
import type { LanguageChoice } from "./i18n/translate";
import {
  createLibraryStorage,
  EMPTY_LIBRARY,
  type Layout,
  type ReaderFontSize,
  type ReaderTheme,
  type StoredLibrary,
} from "./library-storage";
import { hasStoredFile } from "./import/device";

export type { Layout, ReaderFontSize, ReaderTheme } from "./library-storage";

/** Everything kept on the device. Books, files and progress stay separate records. */
type State = StoredLibrary & {
  /** `data` joined for the screens. */
  books: Book[];
  /** False until the saved library has been read from the device. */
  ready: boolean;
  storageError: string | null;
};

const persistence = createLibraryStorage(AsyncStorage);
const EMPTY: StoredLibrary = EMPTY_LIBRARY;

// Example books: added only on request, flagged `sample`, never counted in statistics.
type Sample = {
  id: string;
  title: string;
  author: string | null;
  category: string | null;
  description?: string;
  collections: string[];
  formats: Format[];
  read?: [number, string];
  audio?: [number, string];
  addedDaysAgo: number;
  openedMinutesAgo?: number;
  cover: boolean;
  tone: Tone;
};

const SAMPLE_COLLECTIONS = [
  { id: "sample-classiques", name: "Classiques" },
  { id: "sample-hiver", name: "À finir cet hiver" },
];

const SAMPLES: Sample[] = [
  {
    id: "monte-cristo",
    title: "Le Comte de Monte-Cristo",
    author: "Alexandre Dumas",
    category: "Aventure",
    collections: ["sample-classiques", "sample-hiver"],
    formats: ["EPUB", "M4B"],
    read: [0.42, "Chapitre 48 · page 512 sur 1 216"],
    audio: [0.31, "Chapitre 36 · 32 h 10 restantes"],
    description:
      "Accusé à tort et enfermé au château d'If, Edmond Dantès s'évade, trouve un trésor et revient sous un autre nom régler ses comptes.",
    addedDaysAgo: 21,
    openedMinutesAgo: 95,
    cover: true,
    tone: "tangerine",
  },
  {
    id: "vingt-mille-lieues",
    title: "Vingt mille lieues sous les mers",
    author: "Jules Verne",
    category: "Aventure",
    collections: ["sample-classiques"],
    formats: ["EPUB"],
    read: [0.68, "Deuxième partie · page 301 sur 442"],
    description: "À bord du Nautilus, le professeur Aronnax découvre les fonds marins aux côtés de l'énigmatique capitaine Nemo.",
    addedDaysAgo: 34,
    openedMinutesAgo: 60 * 26,
    cover: true,
    tone: "teal",
  },
  {
    id: "lupin",
    title: "Arsène Lupin, gentleman-cambrioleur",
    author: "Maurice Leblanc",
    category: "Policier",
    collections: ["sample-hiver"],
    formats: ["M4B"],
    audio: [0.15, "Chapitre 2 · 5 h 40 restantes"],
    description: "Neuf aventures du plus élégant des voleurs, toujours un coup d'avance sur l'inspecteur Ganimard.",
    addedDaysAgo: 6,
    openedMinutesAgo: 60 * 50,
    cover: true,
    tone: "magenta",
  },
  {
    id: "tour-du-monde",
    title: "Le Tour du monde en quatre-vingts jours",
    author: "Jules Verne",
    category: "Aventure",
    collections: ["sample-classiques"],
    formats: ["PDF"],
    read: [1, "Terminé"],
    description: "Phileas Fogg parie qu'il fera le tour du monde en quatre-vingts jours, pas un de plus.",
    addedDaysAgo: 58,
    openedMinutesAgo: 60 * 24 * 9,
    cover: true,
    tone: "tangerine",
  },
  {
    id: "horla",
    title: "Le Horla",
    author: "Guy de Maupassant",
    category: "Fantastique",
    collections: [],
    formats: ["EPUB", "MP3"],
    read: [0, "Pas encore commencé"],
    audio: [0, "1 h 05 au total"],
    description: "Le journal d'un homme persuadé qu'une présence invisible s'est installée chez lui.",
    addedDaysAgo: 2,
    cover: true,
    tone: "sun",
  },
  {
    id: "candide",
    title: "Candide",
    author: "Voltaire",
    category: "Philosophie",
    collections: ["sample-classiques"],
    formats: ["EPUB"],
    read: [0.9, "Chapitre 27 · page 108 sur 120"],
    description: "Chassé du plus beau des châteaux, Candide parcourt le monde et met l'optimisme de son maître à l'épreuve.",
    addedDaysAgo: 40,
    openedMinutesAgo: 60 * 24 * 3,
    cover: true,
    tone: "sun",
  },
  {
    id: "miserables",
    title: "Les Misérables",
    author: "Victor Hugo",
    category: "Classique",
    collections: [],
    formats: ["MP3"],
    audio: [0, "57 h au total"],
    addedDaysAgo: 1,
    cover: false,
    tone: "teal",
  },
  {
    id: "carnet-bretagne",
    title: "Carnet de croquis, Bretagne",
    author: null,
    category: null,
    collections: [],
    formats: ["CBZ"],
    read: [0.25, "Planche 12 sur 48"],
    addedDaysAgo: 12,
    openedMinutesAgo: 60 * 24 * 5,
    cover: false,
    tone: "magenta",
  },
];

const DAY = 86_400_000;

function sampleData(now: number): LibraryData {
  const books: BookRecord[] = [];
  const files: BookFile[] = [];
  const progress: Progress[] = [];
  for (const s of SAMPLES) {
    const id = `sample-${s.id}`;
    const opened = s.openedMinutesAgo === undefined ? undefined : now - s.openedMinutesAgo * 60_000;
    books.push({
      id,
      title: s.title,
      author: s.author,
      category: s.category,
      description: s.description ?? null,
      cover: s.cover ? `sample:${s.id}` : null,
      tone: s.tone,
      addedAt: now - s.addedDaysAgo * DAY,
      lastOpenedAt: opened,
      collectionIds: s.collections,
      sample: true,
    });
    for (const format of s.formats) {
      files.push({
        id: `${id}-${format}`,
        bookId: id,
        format,
        name: `${s.title}.${format.toLowerCase()}`,
        size: 0,
        importedAt: now - s.addedDaysAgo * DAY,
        availability: "example",
        uri: null,
      });
    }
    if (s.read) progress.push({ bookId: id, kind: "read", fraction: s.read[0], label: s.read[1], updatedAt: opened ?? now });
    if (s.audio) progress.push({ bookId: id, kind: "audio", fraction: s.audio[0], label: s.audio[1], updatedAt: opened ?? now });
  }
  return { books, files, progress, collections: SAMPLE_COLLECTIONS.map((c) => ({ ...c, createdAt: now })) };
}

const isSampleId = (id: string) => id.startsWith("sample-");

let state: State = { ...EMPTY, books: [], ready: false, storageError: null };
const listeners = new Set<() => void>();
let loadPromise: Promise<void> | null = null;
let writes = Promise.resolve();
let writeVersion = 0;

function notify() {
  for (const listener of listeners) listener();
}

function storedSnapshot(): StoredLibrary {
  const { books: _books, ready: _ready, storageError: _storageError, ...stored } = state;
  return stored;
}

function set(next: Partial<StoredLibrary>, save = true) {
  const data = next.data ?? state.data;
  state = { ...state, ...next, books: next.data ? joinBooks(data) : state.books, ready: true };
  notify();
  if (!save) return;

  const snapshot = storedSnapshot();
  const version = ++writeVersion;
  const saveSnapshot = () => persistence.save(snapshot);
  writes = writes.then(saveSnapshot, saveSnapshot).then(
    () => {
      if (version === writeVersion) {
        state = { ...state, storageError: null };
        notify();
      }
    },
    (error: unknown) => {
      if (version === writeVersion) {
        state = {
          ...state,
          storageError:
            error instanceof Error
              ? error.message
              : "Impossible d’enregistrer la bibliothèque. La dernière sauvegarde valide est conservée.",
        };
        notify();
      }
    },
  );
}

/** Reads the saved library once, the first time a screen asks for it. */
function load() {
  if (loadPromise) return;
  loadPromise = persistence
    .load()
    .then(async (saved) => {
      const files = await Promise.all(
        saved.data.files.map(async (file) => {
          if (file.availability === "example") return file;
          const availability: BookFile["availability"] = (await hasStoredFile(file.uri)) ? "available" : "missing";
          return availability === file.availability ? file : { ...file, availability };
        }),
      );
      const data = files.some((file, index) => file !== saved.data.files[index])
        ? { ...saved.data, files }
        : saved.data;
      state = { ...saved, data, books: joinBooks(data), ready: true, storageError: null };
      notify();
      if (data !== saved.data) set({ data });
    })
    .catch((error: unknown) => {
      state = {
        ...state,
        ready: false,
        storageError:
          error instanceof Error
            ? error.message
            : "Impossible de lire la bibliothèque locale. Aucune donnée n’a été effacée.",
      };
      notify();
    });
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  load();
  return () => {
    listeners.delete(notify);
  };
}

const read = () => state;

export function useLibrary(): State {
  return useSyncExternalStore(subscribe, read, read);
}

/** Retries loading or saving without resetting any stored value. */
export async function retryLibraryStorage(): Promise<void> {
  if (!state.ready) {
    loadPromise = null;
    state = { ...state, storageError: null };
    notify();
    load();
    await loadPromise;
    return;
  }
  const version = ++writeVersion;
  const saveSnapshot = () => persistence.save(storedSnapshot());
  writes = writes.then(saveSnapshot, saveSnapshot).then(
    () => {
      if (version === writeVersion) {
        state = { ...state, storageError: null };
        notify();
      }
    },
    (error: unknown) => {
      if (version === writeVersion) {
        state = {
          ...state,
          storageError:
            error instanceof Error
              ? error.message
              : "Impossible d’enregistrer la bibliothèque. La dernière sauvegarde valide est conservée.",
        };
        notify();
      }
    },
  );
  await writes;
}

export function useBook(id: string | undefined): Book | undefined {
  return useLibrary().books.find((b) => b.id === id);
}

/** Removes a book with its files and progress, and returns the way back, for an Undo toast. */
export function removeBook(id: string): () => void {
  const { data } = state;
  const index = data.books.findIndex((b) => b.id === id);
  if (index < 0) return () => {};
  const book = data.books[index];
  const files = data.files.filter((f) => f.bookId === id);
  const progress = data.progress.filter((p) => p.bookId === id);
  set({
    data: {
      ...data,
      books: data.books.filter((b) => b.id !== id),
      files: data.files.filter((f) => f.bookId !== id),
      progress: data.progress.filter((p) => p.bookId !== id),
    },
  });
  return () => {
    const now = state.data;
    if (now.books.some((b) => b.id === id)) return;
    const books = [...now.books];
    books.splice(Math.min(index, books.length), 0, book);
    set({ data: { ...now, books, files: [...now.files, ...files], progress: [...now.progress, ...progress] } });
  };
}

/** Records that a book was opened, for "Consultés récemment". */
export function markOpened(id: string) {
  const { data } = state;
  if (!data.books.some((b) => b.id === id)) return;
  set({ data: { ...data, books: data.books.map((b) => (b.id === id ? { ...b, lastOpenedAt: Date.now() } : b)) } });
}

/** Saves an EPUB position without changing the separate audio progression. */
export function setReadProgress(id: string, fraction: number, cfi?: string) {
  const { data } = state;
  if (!data.books.some((b) => b.id === id)) return;
  set({
    data: {
      ...data,
      progress: withReadProgress(data.progress, id, fraction, cfi, Date.now()),
    },
  });
}

export function getAudioBookmark(id: string): {
  trackId?: string;
  positionSeconds: number;
  trackPositions?: Readonly<Record<string, number>>;
} {
  const progress = state.data.progress.find((item) => item.bookId === id && item.kind === "audio");
  return {
    trackId: progress?.trackId,
    positionSeconds: progress?.positionSeconds ?? 0,
    trackPositions: progress?.trackPositions,
  };
}

export function getAudioPlaybackRate(id: string): AudioPlaybackRate {
  const book = state.data.books.find((item) => item.id === id);
  return normalizeAudioPlaybackRate(book?.audioPlaybackRate);
}

/** Stores speed as an audio-specific book preference, separate from either progress record. */
export async function setAudioPlaybackRate(id: string, rate: AudioPlaybackRate): Promise<void> {
  if (!isAudioPlaybackRate(rate)) throw new Error("La vitesse de lecture audio n’est pas prise en charge.");
  const { data } = state;
  if (!data.books.some((book) => book.id === id) || !data.files.some((file) => file.bookId === id && isAudio(file.format))) return;
  set({
    data: {
      ...data,
      books: data.books.map((book) => (book.id === id ? { ...book, audioPlaybackRate: rate } : book)),
    },
  });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

/** Saves an audio position while preserving the separate EPUB progress record. */
export async function setAudioProgress(
  id: string,
  positionSeconds: number,
  durationSeconds?: number,
  trackId?: string,
  globalPositionSeconds?: number,
  globalDurationSeconds?: number,
): Promise<void> {
  const { data } = state;
  if (!data.books.some((book) => book.id === id) || !data.files.some((file) => file.bookId === id && isAudio(file.format))) return;
  set({
    data: {
      ...data,
      progress: withAudioProgress(
        data.progress,
        id,
        positionSeconds,
        durationSeconds,
        Date.now(),
        trackId,
        globalPositionSeconds,
        globalDurationSeconds,
      ),
    },
  });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

export async function setAudioTrackDuration(bookId: string, trackId: string, durationSeconds: number): Promise<void> {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
  const { data } = state;
  const file = data.files.find((item) => item.id === trackId && item.bookId === bookId && isAudio(item.format));
  if (!file || (file.durationSeconds !== undefined && Math.abs(file.durationSeconds - durationSeconds) < 1)) return;
  set({
    data: {
      ...data,
      files: data.files.map((item) =>
        item.id === trackId && item.bookId === bookId ? { ...item, durationSeconds } : item,
      ),
    },
  });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

/** Removes the example books and their collections; the user's own books stay. */
export function clearSamples() {
  const { data } = state;
  set({
    data: {
      books: data.books
        .filter((b) => !b.sample)
        .map((b) => ({ ...b, collectionIds: b.collectionIds.filter((c) => !isSampleId(c)) })),
      files: data.files.filter((f) => !isSampleId(f.bookId)),
      progress: data.progress.filter((p) => !isSampleId(p.bookId)),
      collections: data.collections.filter((c) => !isSampleId(c.id)),
    },
  });
}

/** Adds the example books next to the user's own; does nothing for the ones already there. */
export function restoreSamples() {
  const { data } = state;
  const samples = sampleData(Date.now());
  const missing = new Set(samples.books.filter((s) => !data.books.some((b) => b.id === s.id)).map((s) => s.id));
  set({
    data: {
      books: [...data.books, ...samples.books.filter((b) => missing.has(b.id))],
      files: [...data.files, ...samples.files.filter((f) => missing.has(f.bookId))],
      progress: [...data.progress, ...samples.progress.filter((p) => missing.has(p.bookId))],
      collections: [...data.collections, ...samples.collections.filter((c) => !data.collections.some((x) => x.id === c.id))],
    },
  });
}

export function setReaderTheme(readerTheme: ReaderTheme) {
  set({ readerTheme });
}

export function setReaderFontSize(readerFontSize: ReaderFontSize) {
  set({ readerFontSize });
}

export function setLanguage(language: LanguageChoice) {
  set({ language });
}

export function setLayout(layout: Layout) {
  set({ layout });
}

export function setWelcomed() {
  set({ welcomed: true });
}

export function addSearch(query: string) {
  set({ searches: rememberSearch(state.searches, query) });
}

export function clearSearches() {
  set({ searches: [] });
}

export const newId = () => Crypto.randomUUID();

export type NewBook = {
  id: string;
  title: string;
  author: string | null;
  category: string | null;
  description: string | null;
  cover: string | null;
  file: Omit<BookFile, "id" | "bookId">;
};

export type NewAudioTrack = {
  id: string;
  format: Extract<Format, "MP3" | "M4A" | "M4B" | "WAV" | "AAC">;
  name: string;
  chapterTitle: string;
  size: number;
  importedAt: number;
  uri: string;
  durationSeconds?: number;
};

export type AudioTrackChange = {
  id: string;
  chapterTitle: string;
  newFile?: NewAudioTrack;
};

export type NewAudioBook = Omit<NewBook, "file"> & { tracks: NewAudioTrack[] };

function audioFileForBook(bookId: string, track: NewAudioTrack, order: number): BookFile {
  return {
    id: track.id,
    bookId,
    format: track.format,
    name: track.name,
    chapterTitle: track.chapterTitle.trim() || `Chapitre ${order + 1}`,
    order,
    ...(track.durationSeconds ? { durationSeconds: track.durationSeconds } : {}),
    size: track.size,
    importedAt: track.importedAt,
    availability: "available",
    uri: track.uri,
  };
}

/** Adds one book containing ordered audio chapters in one library write. */
export async function addAudioBook(input: NewAudioBook): Promise<void> {
  const { data } = state;
  if (!input.tracks.length) throw new Error("Ajoutez au moins un chapitre audio.");
  if (new Set(input.tracks.map((track) => track.id)).size !== input.tracks.length) {
    throw new Error("Chaque chapitre doit avoir un identifiant distinct.");
  }
  if (
    data.books.some((book) => book.id === input.id) ||
    input.tracks.some((track) => data.files.some((file) => file.id === track.id))
  ) {
    throw new Error("Un livre ou une piste avec cet identifiant existe déjà.");
  }
  const now = Date.now();
  const record: BookRecord = {
    id: input.id,
    title: input.title.trim(),
    author: input.author,
    category: input.category,
    description: input.description,
    cover: input.cover,
    tone: TONES[data.books.length % TONES.length],
    addedAt: now,
    collectionIds: [],
  };
  if (!record.title) throw new Error("Le titre du livre ne peut pas être vide.");
  set({
    data: {
      ...data,
      books: [...data.books, record],
      files: [...data.files, ...input.tracks.map((track, index) => audioFileForBook(input.id, track, index))],
    },
  });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

/** Saves chapter titles/order and appends newly copied tracks as a single library write. */
export async function saveAudioTrackChanges(bookId: string, changes: readonly AudioTrackChange[]): Promise<void> {
  const { data } = state;
  if (!data.books.some((book) => book.id === bookId)) throw new Error("Ce livre n’est plus dans la bibliothèque.");
  const existing = data.files.filter((file) => file.bookId === bookId && isAudio(file.format));
  const additions = changes.filter((change) => change.newFile);
  if (
    additions.some((change) => data.files.some((file) => file.id === change.id))
  ) {
    throw new Error("La liste des chapitres a changé. Rechargez la fiche du livre puis réessayez.");
  }
  const nextFiles = applyAudioChapterChanges(
    existing,
    changes.map((change) => ({
      id: change.id,
      chapterTitle: change.chapterTitle,
      ...(change.newFile ? { newTrack: audioFileForBook(bookId, change.newFile, 0) } : {}),
    })),
  );
  if (!nextFiles) throw new Error("La liste des chapitres a changé. Rechargez la fiche du livre puis réessayez.");
  set({
    data: {
      ...data,
      files: [...data.files.filter((file) => !(file.bookId === bookId && isAudio(file.format))), ...nextFiles],
      progress: withAudioTrackLayout(data.progress, bookId, nextFiles, Date.now()),
    },
  });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

/** Adds an imported book with its file. Missing author, category, description or cover never stop it. */
export async function addBook(input: NewBook): Promise<void> {
  const { data } = state;
  const now = Date.now();
  const record: BookRecord = {
    id: input.id,
    title: input.title,
    author: input.author,
    category: input.category,
    description: input.description,
    cover: input.cover,
    tone: TONES[data.books.length % TONES.length],
    addedAt: now,
    collectionIds: [],
  };
  set({ data: { ...data, books: [...data.books, record], files: [...data.files, { ...input.file, id: newId(), bookId: input.id }] } });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

export type BookEdit = Pick<BookRecord, "title" | "author" | "category" | "description">;

export async function updateBook(id: string, edit: BookEdit): Promise<void> {
  const { data } = state;
  if (!data.books.some((book) => book.id === id)) return;
  set({ data: { ...data, books: data.books.map((b) => (b.id === id ? { ...b, ...edit } : b)) } });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
}

/** Marks every version of a book finished, or puts its progress back to zero. */
export function setFinished(id: string, finished: boolean) {
  const { data } = state;
  const formats = data.files.filter((f) => f.bookId === id).map((f) => f.format);
  set({ data: { ...data, progress: withFinished(data.progress, id, kindsOf(formats), finished, Date.now()) } });
}

/** Creates a collection; returns its id, or null when the name is empty or already used. */
export function createCollection(name: string): string | null {
  const { data } = state;
  if (!collectionNameFree(data.collections, name)) return null;
  const id = newId();
  set({ data: { ...data, collections: [...data.collections, { id, name: name.trim(), createdAt: Date.now() }] } });
  return id;
}

/** Renames a collection; returns false for a blank, duplicate or missing collection. */
export async function renameCollection(id: string, name: string): Promise<boolean> {
  const { data } = state;
  const collections = withRenamedCollection(data.collections, id, name);
  if (!collections) return false;
  set({ data: { ...data, collections } });
  await writes;
  if (state.storageError) throw new Error(state.storageError);
  return true;
}

/** Deletes a collection, never its books, and returns the way back, for an Undo toast. */
export function deleteCollection(id: string): () => void {
  const before = state.data;
  const members = before.books.filter((b) => b.collectionIds.includes(id)).map((b) => b.id);
  const collection = before.collections.find((c) => c.id === id);
  if (!collection) return () => {};
  set({
    data: {
      ...before,
      collections: before.collections.filter((c) => c.id !== id),
      books: before.books.map((b) => ({ ...b, collectionIds: b.collectionIds.filter((c) => c !== id) })),
    },
  });
  return () => {
    const now = state.data;
    if (now.collections.some((c) => c.id === id)) return;
    set({
      data: {
        ...now,
        collections: [...now.collections, collection],
        books: now.books.map((b) => (members.includes(b.id) ? { ...b, collectionIds: [...b.collectionIds, id] } : b)),
      },
    });
  };
}

/** Puts a book in a collection, or takes it out when it is already there. */
export function toggleCollection(bookId: string, collectionId: string) {
  const { data } = state;
  set({
    data: {
      ...data,
      books: data.books.map((b) =>
        b.id !== bookId
          ? b
          : { ...b, collectionIds: b.collectionIds.includes(collectionId) ? b.collectionIds.filter((c) => c !== collectionId) : [...b.collectionIds, collectionId] },
      ),
    },
  });
}
