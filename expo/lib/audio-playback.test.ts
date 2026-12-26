import { expect, test } from "bun:test";

import {
  AudioPlaybackController,
  type AudioBookMetadata,
  type AudioFileReference,
  type AudioPlaybackDependencies,
  type AudioPlaylistPort,
  type AudioPlaylistStatus,
  type AudioTrackChange,
} from "./audio-playback";
import { AUDIO_PLAYBACK_RATES, type AudioPlaybackRate } from "./catalog";

class FakePlaylist implements AudioPlaylistPort {
  private status: AudioPlaylistStatus = {
    currentIndex: 0,
    currentTime: 0,
    duration: 100,
    isLoaded: true,
    isBuffering: false,
    playing: false,
    didJustFinish: false,
    playbackRate: 1,
  };
  private readonly statusListeners = new Set<(status: AudioPlaylistStatus) => void>();
  private readonly trackListeners = new Set<(change: AudioTrackChange) => void>();
  private rate = 1;
  readonly seeks: number[] = [];
  readonly rateChanges: AudioPlaybackRate[] = [];
  readonly metadataUpdates: { title?: string; artist?: string; albumTitle?: string; artworkUrl?: string }[] = [];
  readonly sourceUris: readonly string[];
  activeForLockScreen = false;
  lockScreenMetadata: { title?: string; artist?: string; albumTitle?: string; artworkUrl?: string } | undefined;
  lockScreenOptions: { showNextTrack?: boolean; showPreviousTrack?: boolean } | undefined;
  lockScreenClears = 0;
  destroyed = 0;
  playCalls = 0;
  rateChangeError: Error | null = null;
  seekError: Error | null = null;

  constructor(sourceUris: readonly string[]) {
    this.sourceUris = sourceUris;
  }

  get currentIndex() {
    return this.status.currentIndex;
  }

  get currentTime() {
    return this.status.currentTime;
  }

  get duration() {
    return this.status.duration;
  }

  get playing() {
    return this.status.playing;
  }

  get playbackRate() {
    return this.rate;
  }

  get currentStatus() {
    return this.status;
  }

  addStatusListener(listener: (status: AudioPlaylistStatus) => void) {
    this.statusListeners.add(listener);
    return { remove: () => this.statusListeners.delete(listener) };
  }

  addTrackChangedListener(listener: (change: AudioTrackChange) => void) {
    this.trackListeners.add(listener);
    return { remove: () => this.trackListeners.delete(listener) };
  }

  play() {
    this.playCalls += 1;
    this.emit({ playing: true });
  }

  pause() {
    this.emit({ playing: false });
  }

  next() {
    if (this.currentIndex < this.sourceUris.length - 1) this.transition(this.currentIndex + 1);
  }

  previous() {
    if (this.currentIndex > 0) this.transition(this.currentIndex - 1);
  }

  skipTo(index: number) {
    if (index >= 0 && index < this.sourceUris.length && index !== this.currentIndex) this.transition(index);
  }

  async seekTo(seconds: number) {
    if (this.seekError) throw this.seekError;
    this.seeks.push(seconds);
    this.emit({ currentTime: seconds });
  }

  setPlaybackRate(rate: AudioPlaybackRate) {
    if (this.rateChangeError) throw this.rateChangeError;
    this.rate = rate;
    this.rateChanges.push(rate);
    this.emit({ playbackRate: rate });
  }

  setActiveForLockScreen(
    active: boolean,
    metadata?: { title?: string; artist?: string; albumTitle?: string; artworkUrl?: string },
    options?: { showNextTrack?: boolean; showPreviousTrack?: boolean },
  ) {
    this.activeForLockScreen = active;
    this.lockScreenMetadata = metadata;
    this.lockScreenOptions = options;
  }

  updateLockScreenMetadata(metadata: { title?: string; artist?: string; albumTitle?: string; artworkUrl?: string }) {
    this.lockScreenMetadata = metadata;
    this.metadataUpdates.push(metadata);
  }

  clearLockScreenControls() {
    this.activeForLockScreen = false;
    this.lockScreenClears += 1;
  }

  destroy() {
    this.destroyed += 1;
  }

  emit(update: Partial<AudioPlaylistStatus>) {
    this.status = { ...this.status, ...update };
    for (const listener of this.statusListeners) listener(this.status);
  }

  finishCurrentTrack() {
    if (this.currentIndex < this.sourceUris.length - 1) {
      this.emit({ currentTime: this.duration });
      this.transition(this.currentIndex + 1);
      return;
    }
    this.emit({ currentTime: this.duration, playing: false, didJustFinish: true });
  }

  setCurrentTimeWithoutNotify(seconds: number) {
    this.status = { ...this.status, currentTime: seconds };
  }

  private transition(index: number) {
    const previousIndex = this.currentIndex;
    this.status = {
      ...this.status,
      currentIndex: index,
      currentTime: 0,
      duration: 100,
      isLoaded: true,
      isBuffering: false,
      didJustFinish: false,
      error: undefined,
    };
    for (const listener of this.trackListeners) listener({ previousIndex, currentIndex: index });
    for (const listener of this.statusListeners) listener(this.status);
  }
}

function createHarness(overrides: Partial<AudioPlaybackDependencies> = {}) {
  const playlists: FakePlaylist[] = [];
  const releasedSources: string[] = [];
  const saved: {
    bookId: string;
    trackId: string;
    position: number;
    duration: number | undefined;
    globalPosition: number | undefined;
    globalDuration: number | undefined;
  }[] = [];
  const savedRates: { bookId: string; rate: AudioPlaybackRate }[] = [];
  const savedDurations: { bookId: string; trackId: string; duration: number }[] = [];
  let time = 0;
  const dependencies: AudioPlaybackDependencies = {
    prepare: async () => {},
    resolveSource: async (track) => {
      if (track.availability !== "available" || !track.uri) throw new Error("Fichier introuvable.");
      return {
        uri: track.uri,
        release: () => releasedSources.push(track.uri ?? ""),
      };
    },
    createPlaylist: (sourceUris) => {
      const playlist = new FakePlaylist(sourceUris);
      playlists.push(playlist);
      return playlist;
    },
    getInitialProgress: () => ({ positionSeconds: 0 }),
    saveProgress: async (bookId, trackId, position, duration, globalPosition, globalDuration) => {
      saved.push({ bookId, trackId, position, duration, globalPosition, globalDuration });
    },
    saveTrackDuration: async (bookId, trackId, duration) => {
      savedDurations.push({ bookId, trackId, duration });
    },
    getInitialPlaybackRate: () => 1,
    savePlaybackRate: async (bookId, rate) => {
      savedRates.push({ bookId, rate });
    },
    now: () => time,
    ...overrides,
  };
  return {
    controller: new AudioPlaybackController(dependencies),
    playlists,
    releasedSources,
    saved,
    savedRates,
    savedDurations,
    advanceTime: (milliseconds: number) => {
      time += milliseconds;
    },
  };
}

const file: AudioFileReference = {
  id: "track-1",
  name: "Book.mp3",
  format: "MP3",
  availability: "available",
  uri: "doc:books/book.mp3",
  durationSeconds: 100,
};
const twoTracks = [
  { ...file, id: "track-1", chapterTitle: "Introduction", order: 0 },
  { ...file, id: "track-2", name: "Chapter 1.mp3", chapterTitle: "Chapitre 1", uri: "doc:books/second.mp3", order: 1 },
];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("restores a legacy bookmark, bounds seeks, and saves progress on the same playlist", async () => {
  const harness = createHarness({ getInitialProgress: () => ({ positionSeconds: 20 }) });
  const session = harness.controller.open("book-1", file);
  await flush();

  expect(harness.controller.getSnapshot()).toMatchObject({
    phase: "ready",
    positionSeconds: 20,
    trackId: "track-1",
    trackIndex: 0,
    trackCount: 1,
  });
  expect(harness.playlists).toHaveLength(1);
  expect(harness.playlists[0].seeks).toEqual([20]);

  harness.advanceTime(16_000);
  harness.playlists[0].emit({ currentTime: 24, playing: true });
  await flush();
  expect(harness.saved[0]).toMatchObject({
    bookId: "book-1",
    trackId: "track-1",
    position: 24,
    duration: 100,
    globalPosition: 24,
    globalDuration: 100,
  });

  harness.controller.pause(session);
  expect(harness.controller.getSnapshot().isPlaying).toBe(false);
  await harness.controller.play(session);
  expect(harness.controller.getSnapshot().isPlaying).toBe(true);

  harness.controller.skip(session, 30);
  await flush();
  expect(harness.playlists[0].seeks.at(-1)).toBe(54);
  harness.controller.skip(session, -100);
  await flush();
  expect(harness.playlists[0].seeks.at(-1)).toBe(0);

  await harness.controller.close(session);
  expect(harness.playlists[0].destroyed).toBe(1);
  expect(harness.playlists[0].lockScreenClears).toBe(1);
  expect(harness.releasedSources).toEqual([file.uri]);
  expect(harness.saved.at(-1)).toMatchObject({ bookId: "book-1", trackId: "track-1", position: 0, duration: 100 });
});

test("closing preserves the latest published position when the playlist read is stale", async () => {
  const harness = createHarness();
  const session = harness.controller.open("book-1", file);
  await flush();
  await harness.controller.seek(session, 40);
  harness.playlists[0].setCurrentTimeWithoutNotify(0);

  await harness.controller.close(session);

  expect(harness.saved.at(-1)).toMatchObject({ bookId: "book-1", trackId: "track-1", position: 40 });
});

test("restores a chapter bookmark within the single native playlist", async () => {
  const harness = createHarness({
    getInitialProgress: () => ({
      trackId: "track-2",
      positionSeconds: 32,
      trackPositions: { "track-1": 18, "track-2": 32 },
    }),
  });
  harness.controller.open("book-1", twoTracks);
  await flush();

  expect(harness.controller.getSnapshot()).toMatchObject({
    phase: "ready",
    trackId: "track-2",
    trackIndex: 1,
    positionSeconds: 32,
    trackCount: 2,
  });
  expect(harness.playlists).toHaveLength(1);
  expect(harness.playlists[0].sourceUris).toEqual(["doc:books/book.mp3", "doc:books/second.mp3"]);
  expect(harness.playlists[0].seeks).toEqual([32]);
});

test("restores each chapter's saved position when switching between chapters", async () => {
  const harness = createHarness({
    getInitialProgress: () => ({
      trackId: "track-1",
      positionSeconds: 24,
      trackPositions: { "track-1": 24, "track-2": 47 },
    }),
  });
  const session = harness.controller.open("book-1", twoTracks);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-1", positionSeconds: 24 });

  harness.controller.skipTrack(session, 1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-2", positionSeconds: 47 });

  await harness.controller.seek(session, 52);
  harness.controller.skipTrack(session, -1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-1", positionSeconds: 24 });

  harness.controller.skipTrack(session, 1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-2", positionSeconds: 52 });
  await harness.controller.close(session);
});

test("a duration discovered by the engine is persisted on its chapter", async () => {
  const harness = createHarness();
  const { durationSeconds: _duration, ...unknownDurationFile } = file;
  const session = harness.controller.open("book-1", unknownDurationFile);
  await flush();
  expect(harness.savedDurations).toEqual([{ bookId: "book-1", trackId: "track-1", duration: 100 }]);
  expect(harness.controller.getSnapshot().globalDurationSeconds).toBe(100);
  await harness.controller.close(session);
});

test("changing books destroys the previous playlist and ignores the stale session", async () => {
  const harness = createHarness();
  const firstSession = harness.controller.open("book-1", file);
  await flush();
  const secondFile = { ...file, id: "track-2", uri: "doc:books/book-2.m4a", format: "M4A" as const };
  const secondSession = harness.controller.open("book-2", secondFile);
  await flush();

  await harness.controller.play(firstSession);
  expect(harness.playlists[0].destroyed).toBe(1);
  expect(harness.playlists[0].playCalls).toBe(0);
  expect(harness.playlists[1].playCalls).toBe(0);
  expect(harness.releasedSources).toEqual([file.uri]);

  await harness.controller.close(secondSession);
  expect(harness.playlists[1].destroyed).toBe(1);
  expect(harness.releasedSources).toEqual([file.uri, secondFile.uri]);
});

test("an initialization timeout fails instead of leaving a pending load alive", async () => {
  let continuePrepare: (() => void) | undefined;
  const harness = createHarness({
    loadTimeoutMs: 5,
    prepare: () => new Promise<void>((resolve) => {
      continuePrepare = resolve;
    }),
  });
  harness.controller.open("book-1", file);
  await new Promise((resolve) => setTimeout(resolve, 15));

  expect(harness.controller.getSnapshot().phase).toBe("error");
  expect(harness.controller.getSnapshot().error).toContain("trop de temps");

  continuePrepare?.();
  await flush();
  expect(harness.playlists).toHaveLength(0);
  expect(harness.controller.getSnapshot().phase).toBe("error");
});

test("a missing chapter fails by itself and the next chapter remains playable", async () => {
  const harness = createHarness({
    resolveSource: async (track) => ({
      uri: track.uri ?? "",
      release: () => harness.releasedSources.push(track.uri ?? ""),
      ...(track.id === "track-1" ? { error: "Fichier introuvable." } : {}),
    }),
  });
  const session = harness.controller.open("book-1", twoTracks);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ phase: "error", trackId: "track-1", error: "Fichier introuvable." });

  harness.controller.skipTrack(session, 1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ phase: "ready", trackId: "track-2", trackIndex: 1 });
  await harness.controller.close(session);
});

test("native playlist progression advances chapters and persists both chapter positions", async () => {
  const harness = createHarness();
  const session = harness.controller.open("book-1", twoTracks);
  await flush();
  await harness.controller.play(session);
  harness.playlists[0].emit({ currentTime: 100, playing: true });
  harness.playlists[0].finishCurrentTrack();
  await flush();

  expect(harness.playlists).toHaveLength(1);
  expect(harness.controller.getSnapshot()).toMatchObject({
    phase: "ready",
    trackId: "track-2",
    trackIndex: 1,
    trackCount: 2,
    isPlaying: true,
    globalPositionSeconds: 100,
    globalDurationSeconds: 200,
  });
  expect(harness.saved.some((entry) => entry.trackId === "track-1" && entry.position === 100)).toBe(true);
  expect(harness.saved.some((entry) => entry.trackId === "track-2" && entry.position === 0)).toBe(true);
});

test("manual chapter changes preserve paused or playing state", async () => {
  const harness = createHarness();
  const session = harness.controller.open("book-1", twoTracks);
  await flush();
  await harness.controller.play(session);
  harness.controller.skipTrack(session, 1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-2", isPlaying: true });

  harness.controller.pause(session);
  harness.controller.skipTrack(session, -1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-1", isPlaying: false });
  await harness.controller.close(session);
});

test("system track controls update now-playing metadata on the same playlist", async () => {
  const metadata: AudioBookMetadata = {
    title: "Les Misérables",
    author: "Victor Hugo",
    artworkUrl: "file:///covers/les-miserables.jpg",
  };
  const harness = createHarness();
  const session = harness.controller.open("book-1", twoTracks, metadata);
  await flush();
  const playlist = harness.playlists[0];

  expect(playlist.activeForLockScreen).toBe(true);
  expect(playlist.lockScreenMetadata).toEqual({
    title: "Introduction",
    artist: "Victor Hugo",
    albumTitle: "Les Misérables",
    artworkUrl: "file:///covers/les-miserables.jpg",
  });
  expect(playlist.lockScreenOptions).toEqual({ showNextTrack: true, showPreviousTrack: true });

  playlist.next();
  await flush();
  expect(harness.playlists).toHaveLength(1);
  expect(playlist.lockScreenMetadata).toMatchObject({
    title: "Chapitre 1",
    albumTitle: "Les Misérables",
    artist: "Victor Hugo",
  });
  expect(playlist.metadataUpdates.at(-1)?.title).toBe("Chapitre 1");

  playlist.previous();
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ trackId: "track-1", trackIndex: 0 });
  expect(playlist.lockScreenMetadata?.title).toBe("Introduction");
  playlist.play();
  expect(harness.controller.getSnapshot().isPlaying).toBe(true);
  playlist.pause();
  expect(harness.controller.getSnapshot().isPlaying).toBe(false);
  await harness.controller.close(session);
});

test("all supported rates change the same playlist without moving or pausing it", async () => {
  const harness = createHarness();
  const session = harness.controller.open("book-1", file);
  await flush();
  const playlist = harness.playlists[0];
  await harness.controller.play(session);
  playlist.emit({ currentTime: 27, playing: true });

  for (const rate of AUDIO_PLAYBACK_RATES) {
    harness.controller.setPlaybackRate(session, rate);
    expect(playlist.playbackRate).toBe(rate);
    expect(playlist.currentTime).toBe(27);
    expect(playlist.playing).toBe(true);
    expect(harness.controller.getSnapshot().playbackRate).toBe(rate);
  }
  await flush();

  expect(harness.playlists).toHaveLength(1);
  expect(playlist.rateChanges).toEqual([...AUDIO_PLAYBACK_RATES]);
  expect(harness.savedRates).toEqual(AUDIO_PLAYBACK_RATES.map((rate) => ({ bookId: "book-1", rate })));

  harness.controller.pause(session);
  harness.controller.setPlaybackRate(session, 1.25);
  expect(playlist.playing).toBe(false);
  expect(playlist.currentTime).toBe(27);
  expect(harness.controller.getSnapshot().playbackRate).toBe(1.25);
  await harness.controller.close(session);
});

test("the selected rate restores per book and carries across chapters", async () => {
  const preferences = new Map<string, number>([
    ["book-1", 1.5],
    ["book-2", 0.75],
  ]);
  const harness = createHarness({ getInitialPlaybackRate: (bookId) => preferences.get(bookId) });
  const session = harness.controller.open("book-1", twoTracks);
  await flush();
  expect(harness.controller.getSnapshot().playbackRate).toBe(1.5);
  expect(harness.playlists[0].rateChanges).toEqual([1.5]);
  await harness.controller.play(session);
  harness.controller.skipTrack(session, 1);
  await flush();
  expect(harness.playlists[0].playbackRate).toBe(1.5);

  const otherSession = harness.controller.open("book-2", { ...file, id: "track-3", uri: "other.mp3" });
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ bookId: "book-2", playbackRate: 0.75 });
  expect(harness.playlists[1].rateChanges).toEqual([0.75]);
  await harness.controller.close(otherSession);
});

test("an absent or unsupported saved rate falls back to 1x", async () => {
  for (const invalidRate of [undefined, 1.1, 3, "1.5"]) {
    const harness = createHarness({ getInitialPlaybackRate: () => invalidRate });
    const session = harness.controller.open("book-1", file);
    await flush();
    expect(harness.controller.getSnapshot().playbackRate).toBe(1);
    expect(harness.playlists[0].rateChanges).toEqual([]);
    await harness.controller.close(session);
  }
});

test("engine and preference storage errors do not stop playback", async () => {
  const harness = createHarness({
    savePlaybackRate: async () => {
      throw new Error("Échec de sauvegarde.");
    },
  });
  const session = harness.controller.open("book-1", file);
  await flush();
  const playlist = harness.playlists[0];
  await harness.controller.play(session);
  playlist.emit({ currentTime: 18, playing: true });
  playlist.rateChangeError = new Error("Vitesse non prise en charge.");
  harness.controller.setPlaybackRate(session, 2);

  expect(harness.controller.getSnapshot()).toMatchObject({
    phase: "ready",
    playbackRate: 1,
    playbackRateError: "Vitesse non prise en charge.",
    isPlaying: true,
  });
  expect(playlist.currentTime).toBe(18);

  playlist.rateChangeError = null;
  harness.controller.setPlaybackRate(session, 1.5);
  await flush();
  expect(harness.controller.getSnapshot().playbackRatePersistenceError).toBe("Échec de sauvegarde.");
  expect(harness.controller.getSnapshot().phase).toBe("ready");
  expect(harness.controller.getSnapshot().isPlaying).toBe(true);
  await harness.controller.close(session);
});

test("an engine-reported track error is recoverable by skipping to the next chapter", async () => {
  const harness = createHarness();
  const session = harness.controller.open("book-1", twoTracks);
  await flush();
  harness.playlists[0].emit({ isLoaded: false, isBuffering: false, error: { message: "Format invalide." } });
  expect(harness.controller.getSnapshot()).toMatchObject({ phase: "error", error: "Format invalide." });

  harness.controller.skipTrack(session, 1);
  await flush();
  expect(harness.controller.getSnapshot()).toMatchObject({ phase: "ready", trackId: "track-2" });
  await harness.controller.close(session);
});

test("a final chapter completion saves the end position", async () => {
  const harness = createHarness();
  const session = harness.controller.open("book-1", file);
  await flush();
  harness.playlists[0].finishCurrentTrack();
  await flush();
  expect(harness.saved.some((entry) => entry.trackId === "track-1" && entry.position === 100)).toBe(true);
  await harness.controller.close(session);
});
