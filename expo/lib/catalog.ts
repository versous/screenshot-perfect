// Pure library logic (no react-native imports) so it can be tested with `bun test`.

export type Format = "EPUB" | "PDF" | "CBZ" | "MP3" | "M4A" | "M4B" | "WAV" | "AAC";
export const READING_FORMATS: readonly Format[] = ["EPUB", "PDF", "CBZ"];
export const AUDIO_FORMATS: readonly Format[] = ["MP3", "M4A", "M4B", "WAV", "AAC"];
export const AUDIO_PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type AudioPlaybackRate = (typeof AUDIO_PLAYBACK_RATES)[number];
export const DEFAULT_AUDIO_PLAYBACK_RATE: AudioPlaybackRate = 1;

export function isAudioPlaybackRate(value: unknown): value is AudioPlaybackRate {
  return typeof value === "number" && AUDIO_PLAYBACK_RATES.some((rate) => rate === value);
}

export function normalizeAudioPlaybackRate(value: unknown): AudioPlaybackRate {
  return isAudioPlaybackRate(value) ? value : DEFAULT_AUDIO_PLAYBACK_RATE;
}

export function formatAudioPlaybackRate(rate: AudioPlaybackRate): string {
  return `${String(rate).replace(".", ",")}×`;
}

export type Tone = "sun" | "tangerine" | "teal" | "magenta";
export const TONES: readonly Tone[] = ["sun", "tangerine", "teal", "magenta"];

// Stored records. Books, their files and their progress are kept apart, as are digital and audio progress.

export type BookRecord = {
  id: string;
  title: string;
  /** Missing metadata never blocks a book: author, cover, category and description can all be absent. */
  author: string | null;
  category: string | null;
  description: string | null;
  /** A file or data URI, `sample:<name>` for an example cover, or null for the drawn replacement cover. */
  cover: string | null;
  tone: Tone;
  addedAt: number;
  lastOpenedAt?: number;
  audioPlaybackRate?: AudioPlaybackRate;
  collectionIds: string[];
  /** Example book, added on request and never counted in statistics. */
  sample?: boolean;
};

export type BookFile = {
  id: string;
  bookId: string;
  format: Format;
  /** Original file name, retained for duplicate checks and display. */
  name: string;
  /** Audio chapter metadata; absent on existing single-file books. */
  chapterTitle?: string;
  order?: number;
  durationSeconds?: number;
  size: number;
  importedAt: number;
  availability: "available" | "missing" | "example";
  /** Stable path in the platform's persistent store, or null for old/unavailable examples. */
  uri: string | null;
};

export type ProgressKind = "read" | "audio";
export type Progress = {
  bookId: string;
  kind: ProgressKind;
  fraction: number;
  label?: string;
  positionSeconds?: number;
  durationSeconds?: number;
  /** Audio-only bookmark for the current chapter. Absent on legacy single-file progress. */
  trackId?: string;
  /** Audio-only positions keyed by stable chapter file ID. */
  trackPositions?: Record<string, number>;
  globalPositionSeconds?: number;
  globalDurationSeconds?: number;
  updatedAt: number;
};
export type Collection = { id: string; name: string; createdAt: number };
/** Minutes really spent reading and listening on one day (`YYYY-MM-DD`), written by the readers. */
export type Activity = { day: string; read: number; listened: number };

/** A book as screens show it: its record joined with its files, collections and progress. */
export type Book = BookRecord & {
  formats: Format[];
  files: BookFile[];
  collections: string[];
  /** 0 to 1; undefined when the book has no file of that kind. */
  readProgress?: number;
  audioProgress?: number;
  readPosition?: string;
  audioPosition?: string;
};

export type LibraryData = { books: BookRecord[]; files: BookFile[]; progress: Progress[]; collections: Collection[] };

export function joinBooks(data: LibraryData): Book[] {
  const names = new Map(data.collections.map((c) => [c.id, c.name]));
  return data.books.map((record) => {
    const files = data.files.filter((f) => f.bookId === record.id);
    const formats = [...new Set(files.map((f) => f.format))];
    const of = (kind: ProgressKind) => data.progress.find((p) => p.bookId === record.id && p.kind === kind);
    const read = of("read");
    const audio = of("audio");
    return {
      ...record,
      files,
      formats,
      collections: record.collectionIds.map((id) => names.get(id)).filter((n): n is string => !!n),
      readProgress: formats.some((f) => !isAudio(f)) ? (read?.fraction ?? 0) : undefined,
      audioProgress: formats.some(isAudio) ? (audio?.fraction ?? 0) : undefined,
      readPosition: read?.label,
      audioPosition: audio?.label,
    };
  });
}

export type FormatFilter = "all" | "EPUB" | "PDF" | "CBZ" | "audio";
export type StatusFilter = "all" | "current" | "finished";
export type SortKey = "added" | "title" | "author" | "opened" | "progress";
export type SearchScope = "all" | "title" | "author" | "category" | "collection";

export const isAudio = (f: Format): f is Extract<Format, "MP3" | "M4A" | "M4B" | "WAV" | "AAC"> =>
  AUDIO_FORMATS.includes(f);
export const hasAudio = (b: Pick<Book, "formats">) => b.formats.some(isAudio);
export const hasReading = (b: Pick<Book, "formats">) => b.formats.some((f) => !isAudio(f));
export const isPaired = (b: Pick<Book, "formats">) => hasAudio(b) && hasReading(b);

type Progressed = Pick<Book, "readProgress" | "audioProgress">;
const parts = (b: Progressed) => [b.readProgress, b.audioProgress].filter((p): p is number => p !== undefined);
/** The furthest of the two progressions, for a single bar; each stays shown on its own in the book page. */
export const mainProgress = (b: Progressed) => Math.max(0, ...parts(b));
/** Finished when a version has been completed. */
export const isFinished = (b: Progressed) => parts(b).some((p) => p >= 1);
/** Started and not finished. */
export const isCurrent = (b: Progressed) => !isFinished(b) && parts(b).some((p) => p > 0);

/** Lowercase without accents, so "misérables" finds "Miserables". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterByFormat<B extends Pick<Book, "formats">>(books: readonly B[], filter: FormatFilter): B[] {
  if (filter === "all") return [...books];
  if (filter === "audio") return books.filter(hasAudio);
  return books.filter((b) => b.formats.includes(filter));
}

export function filterByStatus<B extends Progressed>(books: readonly B[], status: StatusFilter): B[] {
  if (status === "current") return books.filter(isCurrent);
  if (status === "finished") return books.filter(isFinished);
  return [...books];
}

export function sortBooks<
  B extends Pick<Book, "title" | "author" | "addedAt" | "lastOpenedAt" | "readProgress" | "audioProgress">,
>(books: readonly B[], key: SortKey): B[] {
  const list = [...books];
  if (key === "added") return list.sort((a, b) => b.addedAt - a.addedAt);
  if (key === "title") return list.sort((a, b) => fold(a.title).localeCompare(fold(b.title), "fr"));
  if (key === "opened") return list.sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
  if (key === "progress") return list.sort((a, b) => mainProgress(b) - mainProgress(a));
  // Books without an author go last instead of being hidden.
  return list.sort((a, b) => {
    if (!a.author) return b.author ? 1 : 0;
    if (!b.author) return -1;
    return fold(a.author).localeCompare(fold(b.author), "fr");
  });
}

export function searchBooks<B extends Pick<Book, "title" | "author" | "category" | "collections">>(
  books: readonly B[],
  query: string,
  scope: SearchScope = "all",
): B[] {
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

export function countBy<B>(books: readonly B[], pick: (b: B) => string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of books) for (const name of pick(b)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function percent(progress: number): string {
  return `${Math.round(progress * 100)} %`;
}

/** Local calendar day of a moment, as `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The seven days of the week that holds `now`, Monday first, each with the minutes really logged (0 when none). */
export function weekOf(activity: readonly Activity[], now: Date): Activity[] {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const day = dayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
    const entry = activity.find((a) => a.day === day);
    return { day, read: entry?.read ?? 0, listened: entry?.listened ?? 0 };
  });
}

export function sizeLabel(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} Go`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

/** Progress records after marking a book finished (every version at 100 %) or unread (every version at 0). */
export function withFinished(progress: readonly Progress[], bookId: string, kinds: readonly ProgressKind[], finished: boolean, now: number): Progress[] {
  const others = progress.filter((p) => p.bookId !== bookId);
  return [...others, ...kinds.map((kind) => ({ bookId, kind, fraction: finished ? 1 : 0, updatedAt: now }))];
}

/** Saves an EPUB position while preserving all audio progress and only replacing the read record. */
export function withReadProgress(progress: readonly Progress[], bookId: string, fraction: number, cfi: string | undefined, now: number): Progress[] {
  const safeFraction = Math.max(0, Math.min(1, fraction));
  const others = progress.filter((p) => !(p.bookId === bookId && p.kind === "read"));
  return [
    ...others,
    {
      bookId,
      kind: "read",
      fraction: safeFraction,
      ...(cfi ? { label: cfi } : {}),
      updatedAt: now,
    },
  ];
}

export function formatAudioTime(seconds: number): string {
  const total = Math.floor(Number.isFinite(seconds) ? Math.max(0, seconds) : 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

/** Saves an audio timestamp without changing EPUB progress or another book's position. */
export function withAudioProgress(
  progress: readonly Progress[],
  bookId: string,
  positionSeconds: number,
  durationSeconds: number | undefined,
  now: number,
  trackId?: string,
  globalPositionSeconds?: number,
  globalDurationSeconds?: number,
): Progress[] {
  const previous = progress.find((item) => item.bookId === bookId && item.kind === "audio");
  const sameTrack = trackId === undefined || trackId === previous?.trackId;
  const safePosition = Number.isFinite(positionSeconds) ? Math.max(0, positionSeconds) : 0;
  const safeDuration =
    Number.isFinite(durationSeconds) && (durationSeconds ?? 0) > 0
      ? durationSeconds
      : sameTrack ? previous?.durationSeconds : undefined;
  const boundedPosition = safeDuration ? Math.min(safePosition, safeDuration) : safePosition;
  const safeGlobalDuration =
    Number.isFinite(globalDurationSeconds) && (globalDurationSeconds ?? 0) > 0
      ? globalDurationSeconds
      : sameTrack ? previous?.globalDurationSeconds : undefined;
  const safeGlobalPosition =
    Number.isFinite(globalPositionSeconds) && (globalPositionSeconds ?? -1) >= 0
      ? globalPositionSeconds
      : sameTrack ? previous?.globalPositionSeconds : undefined;
  const fraction = safeGlobalDuration && safeGlobalPosition !== undefined
    ? Math.max(0, Math.min(1, safeGlobalPosition / safeGlobalDuration))
    : safeDuration ? boundedPosition / safeDuration : 0;
  const label = safeDuration
    ? `${formatAudioTime(boundedPosition)} / ${formatAudioTime(safeDuration)}`
    : formatAudioTime(boundedPosition);
  const trackPositions = {
    ...previous?.trackPositions,
    ...(trackId ? { [trackId]: boundedPosition } : {}),
  };

  return [
    ...progress.filter((item) => !(item.bookId === bookId && item.kind === "audio")),
    {
      bookId,
      kind: "audio",
      fraction,
      label,
      positionSeconds: boundedPosition,
      ...(safeDuration ? { durationSeconds: safeDuration } : {}),
      ...(trackId ? { trackId } : {}),
      ...(Object.keys(trackPositions).length ? { trackPositions } : {}),
      ...(safeGlobalPosition !== undefined ? { globalPositionSeconds: safeGlobalPosition } : {}),
      ...(safeGlobalDuration ? { globalDurationSeconds: safeGlobalDuration } : {}),
      updatedAt: now,
    },
  ];
}

/** Recomputes a saved bookmark's book-wide position after audio tracks are appended or reordered. */
export function withAudioTrackLayout(
  progress: readonly Progress[],
  bookId: string,
  tracks: readonly BookFile[],
  now: number,
): Progress[] {
  const previous = progress.find((item) => item.bookId === bookId && item.kind === "audio");
  if (!previous || !tracks.length) return [...progress];
  const savedTrackIndex = previous.trackId ? tracks.findIndex((track) => track.id === previous.trackId) : 0;
  const missingSavedTrack = previous.trackId !== undefined && savedTrackIndex < 0;
  const currentTrackIndex = missingSavedTrack ? 0 : savedTrackIndex;
  const currentTrack = tracks[currentTrackIndex];
  if (!currentTrack) return [...progress];
  const position = missingSavedTrack ? 0 : previous.positionSeconds;
  const duration = missingSavedTrack
    ? currentTrack.durationSeconds
    : currentTrack.durationSeconds ?? previous.durationSeconds;
  const durations = tracks.map((track) => track.durationSeconds);
  const canCalculateGlobal = position !== undefined && durations.every(
    (item) => typeof item === "number" && Number.isFinite(item) && item > 0,
  );
  const globalDurationSeconds = canCalculateGlobal
    ? durations.reduce<number>((sum, item) => sum + (item ?? 0), 0)
    : undefined;
  const boundedPosition = position === undefined
    ? undefined
    : duration && duration > 0 ? Math.min(Math.max(0, position), duration) : Math.max(0, position);
  const globalPositionSeconds = globalDurationSeconds && boundedPosition !== undefined
    ? durations.slice(0, currentTrackIndex).reduce<number>((sum, item) => sum + (item ?? 0), 0) + boundedPosition
    : undefined;
  const safeDuration = duration && duration > 0 ? duration : undefined;
  const fraction = globalDurationSeconds && globalPositionSeconds !== undefined
    ? globalPositionSeconds / globalDurationSeconds
    : safeDuration && boundedPosition !== undefined
      ? boundedPosition / safeDuration
      : previous.fraction;
  const updated: Progress = {
    ...previous,
    fraction,
    ...(currentTrack.id ? { trackId: currentTrack.id } : {}),
    ...(boundedPosition !== undefined ? { positionSeconds: boundedPosition } : {}),
    ...(safeDuration ? { durationSeconds: safeDuration } : {}),
    ...(globalPositionSeconds !== undefined ? { globalPositionSeconds } : {}),
    ...(globalDurationSeconds ? { globalDurationSeconds } : {}),
    ...(safeDuration && boundedPosition !== undefined
      ? { label: `${formatAudioTime(boundedPosition)} / ${formatAudioTime(safeDuration)}` }
      : {}),
    updatedAt: now,
  };
  if (globalPositionSeconds === undefined) delete updated.globalPositionSeconds;
  if (globalDurationSeconds === undefined) delete updated.globalDurationSeconds;
  return [...progress.filter((item) => !(item.bookId === bookId && item.kind === "audio")), updated];
}

/** The progress kinds a set of formats can have. */
export function kindsOf(formats: readonly Format[]): ProgressKind[] {
  const kinds: ProgressKind[] = [];
  if (formats.some((f) => !isAudio(f))) kinds.push("read");
  if (formats.some(isAudio)) kinds.push("audio");
  return kinds;
}

/** Search history, newest first, without repeats, eight at most. */
export function rememberSearch(history: readonly string[], query: string): string[] {
  const q = query.trim();
  if (!q) return [...history];
  return [q, ...history.filter((h) => fold(h) !== fold(q))].slice(0, 8);
}

/** A collection name is free when no other collection has it, ignoring case and accents. */
export function collectionNameFree(collections: readonly Collection[], name: string): boolean {
  const wanted = fold(name);
  return !!wanted && !collections.some((c) => fold(c.name) === wanted);
}

/** Renames a collection without changing its identity or creation date. */
export function withRenamedCollection(collections: readonly Collection[], id: string, name: string): Collection[] | null {
  const trimmed = name.trim();
  if (!collections.some((collection) => collection.id === id)) return null;
  if (!collectionNameFree(collections.filter((collection) => collection.id !== id), trimmed)) return null;
  return collections.map((collection) => (collection.id === id ? { ...collection, name: trimmed } : collection));
}
