import { describe, expect, test } from "bun:test";

import { applyAudioChapterChanges, chapterTitleFromFilename, sortAudioPicks, sortAudioTracks } from "./audio-chapters";

describe("audio chapter ordering", () => {
  test("sorts chapter numbers numerically rather than lexicographically", () => {
    const picks = [{ name: "10 - Chapitre 10.mp3" }, { name: "2 - Chapitre 2.mp3" }, { name: "1 - Introduction.mp3" }];
    expect(sortAudioPicks(picks).map((pick) => pick.name)).toEqual([
      "1 - Introduction.mp3",
      "2 - Chapitre 2.mp3",
      "10 - Chapitre 10.mp3",
    ]);
  });

  test("derives a readable chapter name from common numbered filenames", () => {
    expect(chapterTitleFromFilename("02_Le voyage.m4b")).toBe("Le voyage");
    expect(chapterTitleFromFilename("Introduction.mp3")).toBe("Introduction");
  });

  test("keeps legacy audio files in their original array order unless chapter order exists", () => {
    const files = [
      { id: "legacy-1", format: "MP3" as const, name: "10.mp3" },
      { id: "legacy-2", format: "MP3" as const, name: "2.mp3" },
    ];
    expect(sortAudioTracks(files).map((file) => file.id)).toEqual(["legacy-1", "legacy-2"]);
    expect(sortAudioTracks([
      { ...files[0], order: 1 },
      { ...files[1], order: 0 },
    ]).map((file) => file.id)).toEqual(["legacy-2", "legacy-1"]);
  });

  test("appends and reorders chapters while retaining the existing track identity", () => {
    const existing = [
      { id: "first", chapterTitle: "Introduction", order: 0 },
      { id: "second", chapterTitle: "Chapitre 1", order: 1 },
    ];
    const newTrack = { id: "third", chapterTitle: "Chapitre 2" };
    expect(applyAudioChapterChanges(existing, [
      { id: "second", chapterTitle: "Chapitre un" },
      { id: "third", chapterTitle: "Chapitre deux", newTrack },
      { id: "first", chapterTitle: "Avant-propos" },
    ])).toEqual([
      { id: "second", chapterTitle: "Chapitre un", order: 0 },
      { id: "third", chapterTitle: "Chapitre deux", order: 1 },
      { id: "first", chapterTitle: "Avant-propos", order: 2 },
    ]);
    expect(applyAudioChapterChanges(existing, [{ id: "first", chapterTitle: "Only one" }])).toBeNull();
  });
});
