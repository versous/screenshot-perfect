import { describe, expect, test } from "bun:test";

import {
  type Book,
  AUDIO_PLAYBACK_RATES,
  DEFAULT_AUDIO_PLAYBACK_RATE,
  filterByFormat,
  filterByStatus,
  formatAudioPlaybackRate,
  formatAudioTime,
  isAudioPlaybackRate,
  isCurrent,
  isFinished,
  joinBooks,
  normalizeAudioPlaybackRate,
  searchBooks,
  sortBooks,
  withAudioTrackLayout,
  weekOf,
} from "./catalog";

const book = (over: Partial<Book> & { id: string; title: string }): Book => ({
  author: null,
  category: null,
  description: null,
  collections: [],
  collectionIds: [],
  files: [],
  formats: ["EPUB"],
  addedAt: 0,
  cover: null,
  tone: "sun",
  ...over,
});

const books = [
  book({ id: "a", title: "Les Misérables", author: "Victor Hugo", formats: ["MP3"], addedAt: 100, category: "Classique" }),
  book({ id: "b", title: "Candide", author: "Voltaire", formats: ["EPUB"], addedAt: 800, collections: ["Classiques"] }),
  book({ id: "c", title: "Carnet", formats: ["CBZ"], addedAt: 500 }),
  book({ id: "d", title: "Monte-Cristo", author: "Alexandre Dumas", formats: ["EPUB", "M4B"], addedAt: 900 }),
];

describe("library filters", () => {
  test("the audio filter keeps every book with an audio file, paired ones included", () => {
    expect(filterByFormat(books, "audio").map((b) => b.id)).toEqual(["a", "d"]);
  });
  test("a format filter keeps only that format", () => {
    expect(filterByFormat(books, "CBZ").map((b) => b.id)).toEqual(["c"]);
  });
});

describe("audio playback speeds", () => {
  test("supports the defined rates and defaults absent or invalid preferences to 1x", () => {
    expect(AUDIO_PLAYBACK_RATES).toEqual([0.75, 1, 1.25, 1.5, 1.75, 2]);
    expect(DEFAULT_AUDIO_PLAYBACK_RATE).toBe(1);
    for (const rate of AUDIO_PLAYBACK_RATES) expect(isAudioPlaybackRate(rate)).toBe(true);
    expect(normalizeAudioPlaybackRate(undefined)).toBe(1);
    expect(normalizeAudioPlaybackRate(1.1)).toBe(1);
    expect(normalizeAudioPlaybackRate("1.5")).toBe(1);
    expect(formatAudioPlaybackRate(0.75)).toBe("0,75×");
    expect(formatAudioPlaybackRate(1)).toBe("1×");
  });
});

describe("library sorting", () => {
  test("by date added, newest first", () => {
    expect(sortBooks(books, "added").map((b) => b.id)).toEqual(["d", "b", "c", "a"]);
  });
  test("by title", () => {
    expect(sortBooks(books, "title").map((b) => b.id)).toEqual(["b", "c", "a", "d"]);
  });
  test("by author, books without an author stay in the list, last", () => {
    expect(sortBooks(books, "author").map((b) => b.id)).toEqual(["d", "a", "b", "c"]);
  });
});

describe("search", () => {
  test("finds by title, ignoring accents and case", () => {
    expect(searchBooks(books, "miserables").map((b) => b.id)).toEqual(["a"]);
  });
  test("finds by author, category and collection", () => {
    expect(searchBooks(books, "dumas").map((b) => b.id)).toEqual(["d"]);
    expect(searchBooks(books, "classique", "category").map((b) => b.id)).toEqual(["a"]);
    expect(searchBooks(books, "classiques", "collection").map((b) => b.id)).toEqual(["b"]);
  });
  test("an empty query returns nothing", () => {
    expect(searchBooks(books, "  ")).toEqual([]);
  });
});

describe("progress", () => {
  const record = { id: "x", title: "X", author: null, category: null, description: null, cover: null, tone: "sun" as const, addedAt: 1, collectionIds: ["c1"] };
  const file = (id: string, format: "EPUB" | "M4B") => ({
    id,
    bookId: "x",
    format,
    name: id,
    size: 1,
    importedAt: 1,
    availability: "available" as const,
    uri: null,
  });

  test("digital and audio progress are stored and shown separately", () => {
    const [joined] = joinBooks({
      books: [record],
      files: [file("f1", "EPUB"), file("f2", "M4B")],
      progress: [{ bookId: "x", kind: "read", fraction: 0.4, updatedAt: 1 }],
      collections: [{ id: "c1", name: "Classiques", createdAt: 1 }],
    });
    expect(joined.readProgress).toBe(0.4);
    expect(joined.audioProgress).toBe(0);
    expect(joined.collections).toEqual(["Classiques"]);
  });
  test("a book has no progress for a kind of file it lacks", () => {
    const [joined] = joinBooks({ books: [record], files: [file("f1", "EPUB")], progress: [], collections: [] });
    expect(joined.audioProgress).toBeUndefined();
  });
  test("in progress means started and not finished", () => {
    expect(isCurrent({ readProgress: 0.3 })).toBe(true);
    expect(isCurrent({ readProgress: 0 })).toBe(false);
    expect(isFinished({ readProgress: 1, audioProgress: 0.2 })).toBe(true);
    const list = [{ readProgress: 0.3 }, { readProgress: 1 }, { audioProgress: 0 }];
    expect(filterByStatus(list, "current")).toEqual([{ readProgress: 0.3 }]);
    expect(filterByStatus(list, "finished")).toEqual([{ readProgress: 1 }]);
  });
});

describe("statistics", () => {
  test("the week shows only minutes that were really logged", () => {
    // Wednesday 23 December 2026: the week runs from Monday 21 to Sunday 27.
    const week = weekOf([{ day: "2026-12-22", read: 30, listened: 10 }, { day: "2026-12-14", read: 99, listened: 0 }], new Date(2026, 11, 23));
    expect(week.map((d) => d.day)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(week.map((d) => d.read)).toEqual([0, 30, 0, 0, 0, 0, 0]);
    expect(week[1].listened).toBe(10);
  });
});

import { collectionNameFree, kindsOf, rememberSearch, withAudioProgress, withFinished, withReadProgress, withRenamedCollection } from "./catalog";

describe("marking a book", () => {
  test("finished sets every version to 100 %, unread back to 0, and leaves other books alone", () => {
    const before = [
      { bookId: "a", kind: "read" as const, fraction: 0.4, updatedAt: 1 },
      { bookId: "b", kind: "read" as const, fraction: 0.2, updatedAt: 1 },
    ];
    const done = withFinished(before, "a", kindsOf(["EPUB", "M4B"]), true, 5);
    expect(done.filter((p) => p.bookId === "a").map((p) => [p.kind, p.fraction])).toEqual([["read", 1], ["audio", 1]]);
    expect(done.find((p) => p.bookId === "b")?.fraction).toBe(0.2);
    const reset = withFinished(done, "a", kindsOf(["EPUB", "M4B"]), false, 6);
    expect(reset.filter((p) => p.bookId === "a").every((p) => p.fraction === 0)).toBe(true);
  });

  test("EPUB CFI progress replaces only the read record and leaves audio progress intact", () => {
    const before = [
      { bookId: "a", kind: "read" as const, fraction: 0.2, label: "epubcfi(/6/2)", updatedAt: 1 },
      { bookId: "a", kind: "audio" as const, fraction: 0.7, updatedAt: 2 },
    ];
    const updated = withReadProgress(before, "a", 0.45, "epubcfi(/6/8)", 9);
    expect(updated.find((p) => p.kind === "read")).toMatchObject({ fraction: 0.45, label: "epubcfi(/6/8)", updatedAt: 9 });
    expect(updated.find((p) => p.kind === "audio")).toMatchObject({ fraction: 0.7, updatedAt: 2 });
  });

  test("audio timestamps are independent, bounded, and formatted for display", () => {
    const before = [
      { bookId: "a", kind: "read" as const, fraction: 0.35, label: "epubcfi(/6/4)", updatedAt: 1 },
      { bookId: "a", kind: "audio" as const, fraction: 0.2, positionSeconds: 20, durationSeconds: 100, updatedAt: 2 },
      { bookId: "b", kind: "audio" as const, fraction: 0.4, positionSeconds: 40, durationSeconds: 100, updatedAt: 3 },
    ];

    const updated = withAudioProgress(before, "a", 120, 100, 9);
    expect(updated.find((p) => p.bookId === "a" && p.kind === "audio")).toMatchObject({
      fraction: 1,
      label: "1:40 / 1:40",
      positionSeconds: 100,
      durationSeconds: 100,
      updatedAt: 9,
    });
    expect(updated.find((p) => p.bookId === "a" && p.kind === "read")).toEqual(before[0]);
    expect(updated.find((p) => p.bookId === "b" && p.kind === "audio")).toEqual(before[2]);

    const withoutDuration = withAudioProgress(updated, "a", -5, undefined, 10);
    expect(withoutDuration.find((p) => p.bookId === "a" && p.kind === "audio")).toMatchObject({
      fraction: 0,
      positionSeconds: 0,
      durationSeconds: 100,
      label: "0:00 / 1:40",
    });
    expect(formatAudioTime(3661)).toBe("1:01:01");
  });

  test("audio bookmarks retain the current chapter and calculate global progress when available", () => {
    const saved = withAudioProgress([], "a", 25, 100, 3, "track-2", 125, 400);
    expect(saved[0]).toMatchObject({
      trackId: "track-2",
      positionSeconds: 25,
      durationSeconds: 100,
      globalPositionSeconds: 125,
      globalDurationSeconds: 400,
      fraction: 0.3125,
    });

    const moved = withAudioProgress(saved, "a", 10, 80, 4, "track-3");
    expect(moved[0]).toMatchObject({ trackId: "track-3", positionSeconds: 10, durationSeconds: 80 });
    expect(moved[0].trackPositions).toEqual({ "track-2": 25, "track-3": 10 });
    expect(moved[0].globalPositionSeconds).toBeUndefined();
    expect(moved[0].globalDurationSeconds).toBeUndefined();

    const restored = withAudioProgress(moved, "a", 35, 100, 5, "track-2");
    expect(restored[0].trackPositions).toEqual({ "track-2": 35, "track-3": 10 });
  });

  test("track reordering recalculates a saved global bookmark by stable track id", () => {
    const saved = [{
      bookId: "a",
      kind: "audio" as const,
      fraction: 0.6,
      positionSeconds: 20,
      durationSeconds: 100,
      trackId: "second",
      globalPositionSeconds: 120,
      globalDurationSeconds: 200,
      updatedAt: 1,
    }];
    const reordered = withAudioTrackLayout(saved, "a", [
      { id: "second", bookId: "a", format: "MP3", name: "second.mp3", size: 1, importedAt: 1, availability: "available", uri: "second", durationSeconds: 100 },
      { id: "first", bookId: "a", format: "MP3", name: "first.mp3", size: 1, importedAt: 1, availability: "available", uri: "first", durationSeconds: 100 },
    ], 2);
    expect(reordered[0]).toMatchObject({
      trackId: "second",
      positionSeconds: 20,
      globalPositionSeconds: 20,
      globalDurationSeconds: 200,
      fraction: 0.1,
      updatedAt: 2,
    });
  });
});

describe("search history", () => {
  test("newest first, no repeats, eight at most, blanks ignored", () => {
    expect(rememberSearch(["verne", "hugo"], " Hugo ")).toEqual(["Hugo", "verne"]);
    expect(rememberSearch(["a"], "  ")).toEqual(["a"]);
    expect(rememberSearch(["1", "2", "3", "4", "5", "6", "7", "8"], "9")).toHaveLength(8);
  });
});

describe("collections", () => {
  test("a name already used, whatever its case or accents, is refused", () => {
    const list = [{ id: "c", name: "À finir", createdAt: 0 }];
    expect(collectionNameFree(list, "a finir")).toBe(false);
    expect(collectionNameFree(list, "  ")).toBe(false);
    expect(collectionNameFree(list, "Voyages")).toBe(true);
  });

  test("renames a collection without changing its id or creation date", () => {
    const list = [
      { id: "c1", name: "À finir", createdAt: 10 },
      { id: "c2", name: "Voyages", createdAt: 20 },
    ];
    expect(withRenamedCollection(list, "c1", "  En cours  ")).toEqual([
      { id: "c1", name: "En cours", createdAt: 10 },
      { id: "c2", name: "Voyages", createdAt: 20 },
    ]);
    expect(withRenamedCollection(list, "c1", "voyages")).toBeNull();
    expect(withRenamedCollection(list, "c1", "  ")).toBeNull();
    expect(withRenamedCollection(list, "missing", "Autre")).toBeNull();
  });
});
