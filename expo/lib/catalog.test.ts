import { describe, expect, test } from "bun:test";

import {
  type Book,
  filterByFormat,
  filterByStatus,
  isCurrent,
  isFinished,
  joinBooks,
  searchBooks,
  sortBooks,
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
  const file = (id: string, format: "EPUB" | "M4B") => ({ id, bookId: "x", format, name: id, size: 1, uri: null });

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

import { collectionNameFree, kindsOf, rememberSearch, withFinished } from "./catalog";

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
});
