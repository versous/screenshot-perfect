import { describe, expect, test } from "bun:test";

import { type Book, filterByFormat, searchBooks, sortBooks } from "./catalog";

const book = (over: Partial<Book> & { id: string; title: string }): Book => ({
  author: null,
  category: null,
  collections: [],
  formats: ["EPUB"],
  addedDaysAgo: 0,
  cover: null,
  tone: "sun",
  ...over,
});

const books = [
  book({ id: "a", title: "Les Misérables", author: "Victor Hugo", formats: ["MP3"], addedDaysAgo: 9, category: "Classique" }),
  book({ id: "b", title: "Candide", author: "Voltaire", formats: ["EPUB"], addedDaysAgo: 2, collections: ["Classiques"] }),
  book({ id: "c", title: "Carnet", formats: ["CBZ"], addedDaysAgo: 5 }),
  book({ id: "d", title: "Monte-Cristo", author: "Alexandre Dumas", formats: ["EPUB", "M4B"], addedDaysAgo: 1 }),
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
