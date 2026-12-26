import { describe, expect, test } from "bun:test";

import {
  createLibraryStorage,
  EMPTY_LIBRARY,
  LIBRARY_STORAGE_KEYS,
  looksLikeLibrary,
  recover,
  type KeyValueStorage,
  type StoredLibrary,
} from "./library-storage";
import { normalizeAudioPlaybackRate } from "./catalog";

class MemoryStorage implements KeyValueStorage {
  values = new Map<string, string>();
  failSetKey: string | null = null;

  async getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  async setItem(key: string, value: string) {
    if (key === this.failSetKey) throw new Error("storage write failed");
    this.values.set(key, value);
  }

  async removeItem(key: string) {
    this.values.delete(key);
  }
}

const oldBook = {
  id: "book-1",
  title: "Candide",
  author: "Voltaire",
  category: null,
  description: null,
  cover: null,
  tone: "sun" as const,
  addedAt: 123,
  collectionIds: [],
};
const oldState = {
  ...EMPTY_LIBRARY,
  data: {
    ...EMPTY_LIBRARY.data,
    books: [oldBook],
    files: [{ id: "file-1", bookId: "book-1", format: "EPUB" as const, name: "Candide.epub", size: 12, uri: "doc:books/old.epub" }],
  },
};

function withBook(state: StoredLibrary, id: string): StoredLibrary {
  return {
    ...state,
    data: {
      ...state.data,
      books: [...state.data.books, { ...oldBook, id, title: id }],
    },
  };
}

describe("versioned local library storage", () => {
  test("migrates the v1 library and retains its exact pre-migration backup", async () => {
    const storage = new MemoryStorage();
    const legacy = JSON.stringify(oldState);
    storage.values.set(LIBRARY_STORAGE_KEYS.legacy, legacy);

    const result = await createLibraryStorage(storage).load();

    expect(result.data.books[0].title).toBe("Candide");
    expect(result.data.files[0]).toMatchObject({
      importedAt: 123,
      availability: "available",
      uri: "doc:books/old.epub",
    });
    expect(result.readerFontSize).toBe(112);
    expect(storage.values.get(LIBRARY_STORAGE_KEYS.backup)).toBe(legacy);
    expect(JSON.parse(storage.values.get(LIBRARY_STORAGE_KEYS.current) ?? "{}").schemaVersion).toBe(2);
  });

  test("persists the reader font size and theme across a fresh storage instance", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    const loaded = await persistence.load();
    await persistence.save({ ...loaded, readerFontSize: 160, readerTheme: "sepia" });

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.readerFontSize).toBe(160);
    expect(restarted.readerTheme).toBe("sepia");
  });

  test("loads an existing v2 backup without a saved font size using the default", async () => {
    const storage = new MemoryStorage();
    storage.values.set(
      LIBRARY_STORAGE_KEYS.current,
      JSON.stringify({
        schemaVersion: 2,
        state: { ...EMPTY_LIBRARY, readerFontSize: undefined },
      }),
    );

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.readerFontSize).toBe(112);
  });

  test("persists metadata that is available after creating a fresh storage instance", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    const loaded = await persistence.load();
    const imported: StoredLibrary = {
      ...loaded,
      data: {
        ...loaded.data,
        books: [oldBook],
        files: [
          {
            id: "file-1",
            bookId: "book-1",
            format: "M4B",
            name: "Candide.m4b",
            size: 456,
            importedAt: 789,
            availability: "available",
            uri: "doc:books/file-1.m4b",
          },
        ],
      },
    };
    await persistence.save(imported);

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.data.files[0]).toMatchObject({
      name: "Candide.m4b",
      size: 456,
      importedAt: 789,
      availability: "available",
      uri: "doc:books/file-1.m4b",
    });
  });

  test("persists audio seconds separately from the read progression", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    const loaded = await persistence.load();
    await persistence.save({
      ...loaded,
      data: {
        ...loaded.data,
        books: [oldBook],
        files: [
          {
            id: "audio-1",
            bookId: oldBook.id,
            format: "M4B",
            name: "Candide.m4b",
            size: 456,
            importedAt: 789,
            availability: "available",
            uri: "doc:books/audio-1.m4b",
          },
        ],
        progress: [
          { bookId: oldBook.id, kind: "read", fraction: 0.3, label: "epubcfi(/6/8)", updatedAt: 10 },
          {
            bookId: oldBook.id,
            kind: "audio",
            fraction: 0.25,
            label: "15:00 / 1:00:00",
            positionSeconds: 900,
            durationSeconds: 3600,
            trackId: "track-1",
            trackPositions: { "track-1": 900, "track-2": 300 },
            updatedAt: 20,
          },
        ],
      },
    });

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.data.progress).toEqual([
      { bookId: oldBook.id, kind: "read", fraction: 0.3, label: "epubcfi(/6/8)", updatedAt: 10 },
      {
        bookId: oldBook.id,
        kind: "audio",
        fraction: 0.25,
        label: "15:00 / 1:00:00",
        positionSeconds: 900,
        durationSeconds: 3600,
        trackId: "track-1",
        trackPositions: { "track-1": 900, "track-2": 300 },
        updatedAt: 20,
      },
    ]);
  });

  test("loads multi-track metadata and chapter bookmarks without changing the storage schema", async () => {
    const storage = new MemoryStorage();
    storage.values.set(
      LIBRARY_STORAGE_KEYS.current,
      JSON.stringify({
        schemaVersion: 2,
        state: {
          ...EMPTY_LIBRARY,
          data: {
            ...EMPTY_LIBRARY.data,
            books: [oldBook],
            files: [{
              id: "track-1",
              bookId: oldBook.id,
              format: "MP3",
              name: "01 Intro.mp3",
              chapterTitle: "Introduction",
              order: 0,
              durationSeconds: 60,
              size: 10,
              importedAt: 123,
              availability: "available",
              uri: "doc:books/track-1.mp3",
            }],
            progress: [{
              bookId: oldBook.id,
              kind: "audio",
              fraction: 0.5,
              positionSeconds: 30,
              durationSeconds: 60,
              trackId: "track-1",
              globalPositionSeconds: 30,
              globalDurationSeconds: 60,
              updatedAt: 456,
            }],
          },
        },
      }),
    );

    const loaded = await createLibraryStorage(storage).load();
    expect(loaded.data.files[0]).toMatchObject({ chapterTitle: "Introduction", order: 0, durationSeconds: 60 });
    expect(loaded.data.progress[0]).toMatchObject({
      positionSeconds: 30,
      trackId: "track-1",
      globalPositionSeconds: 30,
      globalDurationSeconds: 60,
    });
  });

  test("ignores invalid optional chapter metadata while preserving legacy audio progress", async () => {
    const storage = new MemoryStorage();
    storage.values.set(
      LIBRARY_STORAGE_KEYS.current,
      JSON.stringify({
        schemaVersion: 2,
        state: {
          ...EMPTY_LIBRARY,
          data: {
            ...EMPTY_LIBRARY.data,
            books: [oldBook],
            files: [{
              id: "legacy-audio",
              bookId: oldBook.id,
              format: "M4B",
              name: "Candide.m4b",
              chapterTitle: 42,
              order: -1,
              durationSeconds: "unknown",
              size: 12,
              importedAt: 123,
              availability: "available",
              uri: "doc:books/old.m4b",
            }],
            progress: [{
              bookId: oldBook.id,
              kind: "audio",
              fraction: 0.25,
              positionSeconds: 900,
              durationSeconds: 3600,
              trackId: 12,
              globalPositionSeconds: -1,
              updatedAt: 456,
            }],
          },
        },
      }),
    );

    const loaded = await createLibraryStorage(storage).load();
    expect(loaded.data.files[0]).not.toHaveProperty("chapterTitle");
    expect(loaded.data.files[0]).not.toHaveProperty("order");
    expect(loaded.data.files[0]).not.toHaveProperty("durationSeconds");
    expect(loaded.data.progress[0]).toMatchObject({ positionSeconds: 900, durationSeconds: 3600 });
    expect(loaded.data.progress[0]).not.toHaveProperty("trackId");
    expect(loaded.data.progress[0]).not.toHaveProperty("globalPositionSeconds");
  });

  test("persists edited book metadata, collection membership and collection names after restart", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    const loaded = await persistence.load();
    const edited: StoredLibrary = {
      ...loaded,
      data: {
        ...loaded.data,
        books: [
          {
            ...oldBook,
            title: "Titre modifié",
            author: "Auteur modifié",
            category: "Essai",
            description: "Description modifiée",
            collectionIds: ["collection-1"],
          },
        ],
        collections: [{ id: "collection-1", name: "À relire", createdAt: 456 }],
      },
    };
    await persistence.save(edited);

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.data.books[0]).toMatchObject({
      title: "Titre modifié",
      author: "Auteur modifié",
      category: "Essai",
      description: "Description modifiée",
      collectionIds: ["collection-1"],
    });
    expect(restarted.data.collections).toEqual([{ id: "collection-1", name: "À relire", createdAt: 456 }]);
  });

  test("persists independent audio speed preferences per book across restart", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    const loaded = await persistence.load();
    const saved: StoredLibrary = {
      ...loaded,
      data: {
        ...loaded.data,
        books: [
          { ...oldBook, audioPlaybackRate: 1.75 },
          { ...oldBook, id: "book-2", audioPlaybackRate: 0.75 },
        ],
        files: [
          { id: "audio-1", bookId: "book-1", format: "M4B", name: "one.m4b", size: 100, importedAt: 1, availability: "available", uri: "doc:books/one.m4b" },
          { id: "audio-2", bookId: "book-2", format: "MP3", name: "two.mp3", size: 100, importedAt: 1, availability: "available", uri: "doc:books/two.mp3" },
        ],
        progress: [{ bookId: "book-1", kind: "read", fraction: 0.4, label: "epubcfi(/6/8)", updatedAt: 1 }],
      },
    };
    await persistence.save(saved);

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.data.books.map((book) => book.audioPlaybackRate)).toEqual([1.75, 0.75]);
    expect(restarted.data.progress).toEqual(saved.data.progress);
  });

  test("discards an invalid saved audio speed and falls back to 1x without invalidating the library", async () => {
    const storage = new MemoryStorage();
    storage.values.set(
      LIBRARY_STORAGE_KEYS.current,
      JSON.stringify({
        schemaVersion: 2,
        state: {
          ...EMPTY_LIBRARY,
          data: { ...EMPTY_LIBRARY.data, books: [{ ...oldBook, audioPlaybackRate: 1.1 }] },
        },
      }),
    );

    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.data.books[0].audioPlaybackRate).toBeUndefined();
    expect(normalizeAudioPlaybackRate(restarted.data.books[0].audioPlaybackRate)).toBe(1);
  });

  test("rejects collection memberships that point to an unknown collection", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    const loaded = await persistence.load();
    const invalid: StoredLibrary = {
      ...loaded,
      data: {
        ...loaded.data,
        books: [{ ...oldBook, collectionIds: ["missing-collection"] }],
      },
    };

    await expect(persistence.save(invalid)).rejects.toThrow("Les liens entre livres, fichiers et collections sont incohérents.");
    expect(storage.values.size).toBe(0);
  });

  test("a failed write leaves the previous committed library readable", async () => {
    const storage = new MemoryStorage();
    const persistence = createLibraryStorage(storage);
    await persistence.load();
    await persistence.save(withBook(EMPTY_LIBRARY, "saved"));
    const committed = storage.values.get(LIBRARY_STORAGE_KEYS.current);
    storage.failSetKey = LIBRARY_STORAGE_KEYS.current;

    await expect(persistence.save(withBook(EMPTY_LIBRARY, "unsaved"))).rejects.toThrow("dernière sauvegarde valide");

    expect(storage.values.get(LIBRARY_STORAGE_KEYS.current)).toBe(committed);
    const restarted = await createLibraryStorage(storage).load();
    expect(restarted.data.books.map((book) => book.id)).toEqual(["saved"]);
  });

  test("recovers a committed journal entry after an interrupted promotion", async () => {
    const storage = new MemoryStorage();
    const pending = JSON.stringify({ schemaVersion: 2, state: withBook(EMPTY_LIBRARY, "recovered") });
    storage.values.set(LIBRARY_STORAGE_KEYS.pending, pending);

    const recovered = await createLibraryStorage(storage).load();

    expect(recovered.data.books.map((book) => book.id)).toEqual(["recovered"]);
    expect(storage.values.get(LIBRARY_STORAGE_KEYS.current)).toBe(pending);
  });

  test("does not turn corrupt saved data into an empty library or delete its keys", async () => {
    const storage = new MemoryStorage();
    storage.values.set(LIBRARY_STORAGE_KEYS.current, "{");
    storage.values.set(LIBRARY_STORAGE_KEYS.backup, "not json");
    const before = new Map(storage.values);

    await expect(createLibraryStorage(storage).load()).rejects.toThrow("aucune donnée n’a été effacée");

    expect(storage.values).toEqual(before);
  });
});

const lib = (title: string) => JSON.stringify({ data: { books: [{ title }], files: [], progress: [], collections: [] } });

describe("reading the saved library back", () => {
  test("nothing saved yet is an empty library", () => {
    expect(recover(null, null, looksLikeLibrary)).toEqual({ status: "empty" });
  });
  test("the saved library is used when it reads well", () => {
    const r = recover(lib("A"), lib("B"), looksLikeLibrary);
    expect(r.status === "ok" && r.from).toBe("main");
  });
  test("a damaged library falls back to its last good copy", () => {
    const r = recover('{"data":{"books":[', lib("B"), looksLikeLibrary);
    expect(r.status === "ok" && r.from).toBe("backup");
    expect(r.status === "ok" && (r.value.data.books[0] as { title: string }).title).toBe("B");
  });
  test("a lost library falls back to its last good copy", () => {
    expect(recover(null, lib("B"), looksLikeLibrary).status).toBe("ok");
  });
  test("a damaged library without a good copy is never read as empty", () => {
    expect(recover("not json", null, looksLikeLibrary)).toEqual({ status: "failed" });
    expect(recover('{"data":{"books":"x"}}', "{}", looksLikeLibrary)).toEqual({ status: "failed" });
  });
});
