// Pure import rules (no react-native imports) so they can be tested with `bun test`.
import { type BookFile, type Format, isAudio } from "../catalog";

/** Largest file accepted, in bytes. */
export const MAX_FILE_SIZE = 2 * 1024 ** 3;
/** Above this size an archive is not opened to look for metadata: the book is imported with its file name. */
export const MAX_ANALYSIS_SIZE = 150 * 1024 ** 2;

const BY_EXTENSION: Record<string, Format> = {
  epub: "EPUB",
  pdf: "PDF",
  cbz: "CBZ",
  mp3: "MP3",
  m4a: "M4A",
  m4b: "M4B",
  wav: "WAV",
  aac: "AAC",
};

const BY_MIME: Record<string, Format> = {
  "application/epub+zip": "EPUB",
  "application/pdf": "PDF",
  "application/vnd.comicbook+zip": "CBZ",
  "application/x-cbz": "CBZ",
  "audio/mpeg": "MP3",
  "audio/mp3": "MP3",
  "audio/x-m4a": "M4A",
  "audio/x-m4b": "M4B",
  "audio/wav": "WAV",
  "audio/x-wav": "WAV",
  "audio/aac": "AAC",
};

/** The supported format of a picked file, from its extension first, then its type; null when unsupported. */
export function formatOf(name: string, mime?: string | null): Format | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase();
  if (ext && BY_EXTENSION[ext]) return BY_EXTENSION[ext];
  if (ext) return null;
  return (mime && BY_MIME[mime.toLowerCase()]) || null;
}

export type ImportProblem = "unsupported" | "tooLarge" | "empty";

export function checkFile(name: string, size: number | undefined, mime?: string | null): { format: Format } | { problem: ImportProblem } {
  const format = formatOf(name, mime);
  if (!format) return { problem: "unsupported" };
  if (size === 0) return { problem: "empty" };
  if (size !== undefined && size > MAX_FILE_SIZE) return { problem: "tooLarge" };
  return { format };
}

/** A file already in the library with the same name and size. */
export function findDuplicate(files: readonly BookFile[], name: string, size: number | undefined): BookFile | undefined {
  const wanted = name.trim().toLowerCase();
  return files.find((f) => f.name.trim().toLowerCase() === wanted && (size === undefined || f.size === size));
}

const tidy = (text: string) => text.replace(/[_.]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Title and author guessed from a file name: "Author - Title.epub" gives both, anything else gives the title only.
 * Always returns a title, so a file without metadata can still be imported.
 */
export function guessFromName(name: string): { title: string; author: string | null } {
  const base = name.replace(/\.[a-z0-9]+$/i, "");
  const split = / [-–—] /.exec(base);
  if (split) {
    const author = tidy(base.slice(0, split.index));
    const title = tidy(base.slice(split.index + split[0].length));
    if (author && title) return { title, author };
  }
  return { title: tidy(base) || name, author: null };
}

/** The category proposed in the review form: the file's own subject first, then what the format implies. */
export function suggestCategory(format: Format, subject: string | null | undefined, comics: string, audiobook: string): string | null {
  const own = subject?.trim();
  if (own) return own.charAt(0).toUpperCase() + own.slice(1);
  if (format === "CBZ") return comics;
  if (isAudio(format)) return audiobook;
  return null;
}

export type SaveProblem = "space" | "permission" | "save";

/** Why keeping a file failed, from what the phone reported: no room left, no right to read it, or anything else. */
export function saveProblemOf(error: unknown): SaveProblem {
  const text = String((error as { message?: unknown } | null)?.message ?? error ?? "").toLowerCase();
  if (/enospc|no space|not enough (free )?(space|storage)|insufficient|disk (is )?full|quota/.test(text)) return "space";
  if (/eacces|eperm|permission|denied|securityexception|not (allowed|permitted)/.test(text)) return "permission";
  return "save";
}

/** Whether the first bytes are those of the format. Audio files start in too many ways to be checked. */
export function headMatches(format: Format, head: Uint8Array): boolean {
  const starts = (text: string) => head.length >= text.length && [...text].every((ch, i) => head[i] === ch.charCodeAt(0));
  if (format === "PDF") return starts("%PDF");
  if (format === "EPUB" || format === "CBZ") return starts("PK");
  return true;
}
