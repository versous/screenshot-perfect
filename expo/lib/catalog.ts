// Pure library logic (no react-native imports) so it can be tested with `bun test`.

export type Format = "EPUB" | "PDF" | "CBZ" | "MP3" | "M4A" | "M4B" | "WAV" | "AAC";
export const READING_FORMATS: readonly Format[] = ["EPUB", "PDF", "CBZ"];
export const AUDIO_FORMATS: readonly Format[] = ["MP3", "M4A", "M4B", "WAV", "AAC"];

export type Tone = "sun" | "tangerine" | "teal" | "magenta";

export type Book = {
  id: string;
  title: string;
  /** Missing metadata never blocks a book: author, cover and category can all be absent. */
  author: string | null;
  category: string | null;
  collections: string[];
  formats: Format[];
  /** 0 to 1; undefined when the book has no file of that kind. Digital and audio progress are kept apart. */
  readProgress?: number;
  audioProgress?: number;
  readPosition?: string;
  audioPosition?: string;
  description?: string;
  addedDaysAgo: number;
  lastOpenedMinutesAgo?: number;
  cover: number | null;
  tone: Tone;
};

export type FormatFilter = "all" | "EPUB" | "PDF" | "CBZ" | "audio";
export type SortKey = "added" | "title" | "author";
export type SearchScope = "all" | "title" | "author" | "category" | "collection";

export const isAudio = (f: Format) => AUDIO_FORMATS.includes(f);
export const hasAudio = (b: Book) => b.formats.some(isAudio);
export const hasReading = (b: Book) => b.formats.some((f) => !isAudio(f));
export const isPaired = (b: Book) => hasAudio(b) && hasReading(b);

/** Lowercase without accents, so "misérables" finds "Miserables". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterByFormat(books: readonly Book[], filter: FormatFilter): Book[] {
  if (filter === "all") return [...books];
  if (filter === "audio") return books.filter(hasAudio);
  return books.filter((b) => b.formats.includes(filter));
}

export function sortBooks(books: readonly Book[], key: SortKey): Book[] {
  const list = [...books];
  if (key === "added") return list.sort((a, b) => a.addedDaysAgo - b.addedDaysAgo);
  if (key === "title") return list.sort((a, b) => fold(a.title).localeCompare(fold(b.title), "fr"));
  // Books without an author go last instead of being hidden.
  return list.sort((a, b) => {
    if (!a.author) return b.author ? 1 : 0;
    if (!b.author) return -1;
    return fold(a.author).localeCompare(fold(b.author), "fr");
  });
}

export function searchBooks(books: readonly Book[], query: string, scope: SearchScope = "all"): Book[] {
  const q = fold(query);
  if (!q) return [];
  const has = (value: string | null | undefined) => !!value && fold(value).includes(q);
  return books.filter((b) => {
    const title = has(b.title);
    const author = has(b.author);
    const category = has(b.category);
    const collection = b.collections.some(has);
    if (scope === "title") return title;
    if (scope === "author") return author;
    if (scope === "category") return category;
    if (scope === "collection") return collection;
    return title || author || category || collection;
  });
}

export function countBy(books: readonly Book[], pick: (b: Book) => string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of books) for (const name of pick(b)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function percent(progress: number): string {
  return `${Math.round(progress * 100)} %`;
}

export function agoLabel(minutes: number): string {
  if (minutes < 60) return `il y a ${Math.max(1, Math.round(minutes))} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "hier" : `il y a ${days} jours`;
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}
