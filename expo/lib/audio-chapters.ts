import type { BookFile } from "./catalog";
import { isAudio } from "./catalog";

const naturalOrder = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

export function chapterTitleFromFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  const withoutNumber = base.replace(/^\s*\d{1,4}(?:\s*[-._)]\s*|\s+)/, "");
  return withoutNumber.replace(/[_.]+/g, " ").replace(/\s+/g, " ").trim() || base.trim() || name;
}

export function sortAudioPicks<T extends { name: string }>(picks: readonly T[]): T[] {
  return picks
    .map((pick, index) => ({ pick, index }))
    .sort((a, b) => naturalOrder.compare(a.pick.name, b.pick.name) || a.index - b.index)
    .map(({ pick }) => pick);
}

export function sortAudioTracks<T extends Pick<BookFile, "id" | "format"> & Partial<Pick<BookFile, "name" | "order">>>(
  files: readonly T[],
): T[] {
  return files
    .filter((file) => isAudio(file.format))
    .map((file, index) => ({ file, index, order: file.order ?? index }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map(({ file }) => file);
}

export type AudioChapterChange<T> = { id: string; chapterTitle: string; newTrack?: T };

export function applyAudioChapterChanges<
  T extends { id: string; chapterTitle?: string; order?: number },
>(
  existing: readonly T[],
  changes: readonly AudioChapterChange<T>[],
): Array<T & { chapterTitle: string; order: number }> | null {
  const existingById = new Map(existing.map((track) => [track.id, track]));
  const ids = changes.map((change) => change.id);
  if (new Set(ids).size !== ids.length) return null;
  const selectedExisting = changes.filter((change) => !change.newTrack).map((change) => change.id);
  if (
    selectedExisting.length !== existing.length ||
    selectedExisting.some((id) => !existingById.has(id)) ||
    changes.some((change) => change.newTrack && change.newTrack.id !== change.id)
  ) {
    return null;
  }
  return changes.map((change, order) => {
    const track = change.newTrack ?? existingById.get(change.id);
    if (!track) return null;
    return {
      ...track,
      chapterTitle: change.chapterTitle.trim() || `Chapitre ${order + 1}`,
      order,
    };
  }).filter((track): track is T & { chapterTitle: string; order: number } => track !== null);
}
