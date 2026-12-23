import { describe, expect, test } from "bun:test";

import { dictionaries, resolveLanguage, translator } from "./translate";

describe("languages", () => {
  test("French and English hold exactly the same texts", () => {
    expect(Object.keys(dictionaries.en).sort()).toEqual(Object.keys(dictionaries.fr).sort());
  });
  test("the phone's language is used when Lectoria speaks it, French otherwise", () => {
    expect(resolveLanguage("system", "en-US")).toBe("en");
    expect(resolveLanguage("system", "de-DE")).toBe("fr");
    expect(resolveLanguage("system", undefined)).toBe("fr");
    expect(resolveLanguage("en", "fr-FR")).toBe("en");
  });
  test("counts are written in each language's own plural", () => {
    expect(translator("fr").tn("common.books", 0)).toBe("0 livre");
    expect(translator("fr").tn("common.books", 2)).toBe("2 livres");
    expect(translator("en").tn("common.books", 0)).toBe("0 books");
    expect(translator("en").tn("common.books", 1)).toBe("1 book");
  });
});
