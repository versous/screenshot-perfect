import { describe, expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";

import { readCbz, readEpub } from "./archive";
import { copyStream } from "./copy-stream";
import { inspectMetadata, validateFileHeader } from "./inspect";
import { checkFile, findDuplicate, formatOf, guessFromName, headMatches, MAX_FILE_SIZE, saveProblemOf, suggestCategory } from "./rules";

describe("supported formats", () => {
  test("EPUB, PDF, CBZ, MP3, M4A, M4B, WAV and AAC are accepted", () => {
    const names = ["a.epub", "a.PDF", "a.cbz", "a.mp3", "a.m4a", "a.m4b", "a.wav", "a.aac"];
    expect(names.map((n) => formatOf(n))).toEqual(["EPUB", "PDF", "CBZ", "MP3", "M4A", "M4B", "WAV", "AAC"]);
  });
  test("anything else is refused", () => {
    expect(checkFile("notes.docx", 10)).toEqual({ problem: "unsupported" });
    expect(checkFile("archive.cbr", 10)).toEqual({ problem: "unsupported" });
  });
  test("a file without extension is recognised by its type", () => {
    expect(formatOf("livre", "application/epub+zip")).toBe("EPUB");
  });
  test("a file that is too large or empty is refused", () => {
    expect(checkFile("a.m4b", MAX_FILE_SIZE + 1)).toEqual({ problem: "tooLarge" });
    expect(checkFile("a.m4b", 0)).toEqual({ problem: "empty" });
    expect(checkFile("a.m4b", MAX_FILE_SIZE)).toEqual({ format: "M4B" });
  });
});

describe("duplicates", () => {
  const files = [{
    id: "f",
    bookId: "b",
    format: "EPUB" as const,
    name: "Candide.epub",
    size: 1200,
    importedAt: 0,
    availability: "available" as const,
    uri: null,
  }];
  test("the same name and size is a duplicate", () => {
    expect(findDuplicate(files, "candide.EPUB", 1200)?.bookId).toBe("b");
  });
  test("the same name with another size is not", () => {
    expect(findDuplicate(files, "Candide.epub", 999)).toBeUndefined();
  });
});

describe("missing metadata never blocks an import", () => {
  test("the file name always gives a title", () => {
    expect(guessFromName("Victor Hugo - Les_Misérables.mp3")).toEqual({ title: "Les Misérables", author: "Victor Hugo" });
    expect(guessFromName("scan_0042.pdf")).toEqual({ title: "scan 0042", author: null });
    expect(guessFromName(".epub").title).toBeTruthy();
  });
  test("a category is proposed from the subject, then from the format", () => {
    expect(suggestCategory("EPUB", "aventure", "BD", "Audio")).toBe("Aventure");
    expect(suggestCategory("CBZ", null, "BD", "Audio")).toBe("BD");
    expect(suggestCategory("PDF", null, "BD", "Audio")).toBeNull();
  });
});

describe("reading an EPUB", () => {
  const opf = `<?xml version="1.0"?><package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Candide &amp; l'Optimisme</dc:title><dc:creator opf:role="aut">Voltaire</dc:creator>
    <dc:description>&lt;p&gt;Un conte.&lt;/p&gt;</dc:description><dc:subject>Philosophie</dc:subject>
    <meta name="cover" content="img1"/></metadata>
    <manifest><item id="img1" href="images/cover.jpg" media-type="image/jpeg"/></manifest></package>`;
  const epub = zipSync({
    "META-INF/container.xml": strToU8(`<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/images/cover.jpg": new Uint8Array([1, 2, 3]),
  });

  test("title, author, description, subject and cover are found", () => {
    const found = readEpub(epub);
    expect(found.title).toBe("Candide & l'Optimisme");
    expect(found.author).toBe("Voltaire");
    expect(found.description).toBe("Un conte.");
    expect(found.subject).toBe("Philosophie");
    expect(found.cover).toEqual({ bytes: new Uint8Array([1, 2, 3]), mime: "image/jpeg" });
  });
  test("a file that is not an EPUB is reported, not accepted", () => {
    expect(() => readEpub(strToU8("not a zip at all"))).toThrow();
    expect(() => readEpub(zipSync({ "hello.txt": strToU8("x") }))).toThrow();
  });
});

describe("reading a CBZ", () => {
  test("the first page in reading order is the cover", () => {
    const cbz = zipSync({ "p10.jpg": new Uint8Array([10]), "p2.jpg": new Uint8Array([2]), "info.txt": strToU8("x") });
    const found = readCbz(cbz);
    expect(found.pages).toBe(2);
    expect(found.cover?.bytes).toEqual(new Uint8Array([2]));
  });
  test("an archive without images is invalid", () => {
    expect(() => readCbz(zipSync({ "info.txt": strToU8("x") }))).toThrow();
  });
});

describe("file content checks", () => {
  test("accepts recognizable headers for PDF and audio, rejects a mismatched file", () => {
    expect(() => validateFileHeader("PDF", new TextEncoder().encode("%PDF-1.7"))).not.toThrow();
    expect(() => validateFileHeader("MP3", new TextEncoder().encode("ID3"))).not.toThrow();
    expect(() => validateFileHeader("M4B", new TextEncoder().encode("\u0000\u0000\u0000\u0018ftypM4B "))).not.toThrow();
    expect(() => validateFileHeader("WAV", new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WAVE"))).not.toThrow();
    expect(() => validateFileHeader("AAC", new Uint8Array([0xff, 0xf1]))).not.toThrow();
    expect(() => validateFileHeader("PDF", new TextEncoder().encode("not a PDF"))).toThrow();
  });

  test("metadata uses EPUB fields and CBZ cover, while unknown fields use the original file name", () => {
    const epub = zipSync({
      "META-INF/container.xml": strToU8('<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>'),
      "book.opf": strToU8('<package><metadata xmlns:dc="x"><dc:title>La Mer</dc:title><dc:creator>Camus</dc:creator></metadata></package>'),
    });
    expect(inspectMetadata("Camus - La_Mer.epub", "EPUB", epub)).toMatchObject({
      title: "La Mer",
      author: "Camus",
    });
    expect(inspectMetadata("Le_Horla.cbz", "CBZ").title).toBe("Le Horla");
  });
});

describe("persistent file copy", () => {
  test("copies streams in chunks and reports progress without buffering the whole file", async () => {
    const written: number[] = [];
    const progress: number[] = [];
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        controller.enqueue(new Uint8Array([3]));
        controller.close();
      },
    });
    const destination = new WritableStream<Uint8Array>({
      write(chunk) {
        written.push(...chunk);
      },
    });

    await copyStream(source, destination, 3, undefined, ({ copied }) => progress.push(copied));

    expect(written).toEqual([1, 2, 3]);
    expect(progress).toEqual([0, 2, 3]);
  });

  test("cancels a copy and rejects instead of committing a partial stream", async () => {
    const controller = new AbortController();
    const source = new ReadableStream<Uint8Array>({
      start(stream) {
        stream.enqueue(new Uint8Array([1, 2]));
        stream.enqueue(new Uint8Array([3]));
        stream.close();
      },
    });
    const destination = new WritableStream<Uint8Array>();

    await expect(
      copyStream(source, destination, 3, controller.signal, ({ copied }) => {
        if (copied > 0) controller.abort();
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("why keeping a file failed", () => {
  test("no room left on the phone", () => {
    expect(saveProblemOf(new Error("write failed: ENOSPC (No space left on device)"))).toBe("space");
  });
  test("no right to read the file", () => {
    expect(saveProblemOf(new Error("java.lang.SecurityException: Permission Denial: reading content://…"))).toBe("permission");
  });
  test("anything else is a copy error", () => {
    expect(saveProblemOf(new Error("boom"))).toBe("save");
    expect(saveProblemOf(undefined)).toBe("save");
  });
});

describe("a file whose content is not its format", () => {
  const bytes = (text: string) => new Uint8Array([...text].map((c) => c.charCodeAt(0)));
  test("a PDF starts with %PDF", () => {
    expect(headMatches("PDF", bytes("%PDF-1.7"))).toBe(true);
    expect(headMatches("PDF", bytes("hello world"))).toBe(false);
  });
  test("an EPUB or a CBZ is a zip archive", () => {
    expect(headMatches("EPUB", bytes("PK\u0003\u0004"))).toBe(true);
    expect(headMatches("CBZ", bytes("Rar!"))).toBe(false);
  });
  test("audio is not judged on its first bytes", () => {
    expect(headMatches("MP3", bytes("ID3"))).toBe(true);
    expect(headMatches("M4B", new Uint8Array(0))).toBe(true);
  });
});
