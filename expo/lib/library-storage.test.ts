import { describe, expect, test } from "bun:test";

import { looksLikeLibrary, recover } from "./library-storage";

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
