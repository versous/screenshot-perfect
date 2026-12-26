import type { BookFile } from "./catalog";
import {
  DEFAULT_AUDIO_PLAYBACK_RATE,
  normalizeAudioPlaybackRate,
  type AudioPlaybackRate,
} from "./catalog";
import { sortAudioTracks } from "./audio-chapters";

export type AudioFileReference = Pick<BookFile, "id" | "format" | "uri" | "availability"> &
  Partial<Pick<BookFile, "name" | "chapterTitle" | "order" | "durationSeconds">>;

export type AudioPlaylistStatus = {
  currentIndex: number;
  currentTime: number;
  duration: number;
  isLoaded: boolean;
  isBuffering: boolean;
  playing: boolean;
  didJustFinish: boolean;
  playbackRate: number;
  error?: unknown;
};

export type AudioPlaybackStatus = AudioPlaylistStatus;
export type AudioTrackChange = { previousIndex: number; currentIndex: number };
export type AudioLockScreenMetadata = {
  title?: string;
  artist?: string;
  albumTitle?: string;
  artworkUrl?: string;
};
export type AudioBookMetadata = { title: string; author: string | null; artworkUrl?: string };

type Subscription = { remove(): void };

export type AudioPlaylistPort = {
  currentIndex: number;
  currentTime: number;
  duration: number;
  playing: boolean;
  playbackRate: number;
  currentStatus: AudioPlaylistStatus;
  addStatusListener(listener: (status: AudioPlaylistStatus) => void): Subscription;
  addTrackChangedListener(listener: (change: AudioTrackChange) => void): Subscription;
  play(): void;
  pause(): void;
  next(): void;
  previous(): void;
  skipTo(index: number): void;
  seekTo(seconds: number): Promise<void>;
  setPlaybackRate(rate: AudioPlaybackRate): void;
  setActiveForLockScreen(
    active: boolean,
    metadata?: AudioLockScreenMetadata,
    options?: { showNextTrack?: boolean; showPreviousTrack?: boolean },
  ): void;
  updateLockScreenMetadata(metadata: AudioLockScreenMetadata): void;
  clearLockScreenControls(): void;
  destroy(): void;
};

export type AudioSourceHandle = { uri: string; release(): void; error?: string };
export type AudioPlaybackPhase = "idle" | "loading" | "ready" | "error";
export type AudioPlaybackSnapshot = {
  bookId: string | null;
  phase: AudioPlaybackPhase;
  trackId: string | null;
  chapterTitle: string | null;
  trackIndex: number;
  trackCount: number;
  positionSeconds: number;
  durationSeconds: number | null;
  globalPositionSeconds: number | null;
  globalDurationSeconds: number | null;
  isPlaying: boolean;
  isBuffering: boolean;
  playbackRate: AudioPlaybackRate;
  playbackRateError: string | null;
  playbackRatePersistenceError: string | null;
  error: string | null;
  persistenceError: string | null;
};

export type AudioBookmark = {
  trackId?: string;
  positionSeconds: number;
  trackPositions?: Readonly<Record<string, number>>;
};

export type AudioPlaybackDependencies = {
  prepare(): Promise<void>;
  resolveSource(file: AudioFileReference): Promise<AudioSourceHandle>;
  createPlaylist(sourceUris: readonly string[]): AudioPlaylistPort;
  getInitialProgress(bookId: string): AudioBookmark;
  saveProgress(
    bookId: string,
    trackId: string,
    positionSeconds: number,
    durationSeconds: number | undefined,
    globalPositionSeconds: number | undefined,
    globalDurationSeconds: number | undefined,
  ): Promise<void>;
  saveTrackDuration(bookId: string, trackId: string, durationSeconds: number): Promise<void>;
  getInitialPlaybackRate(bookId: string): unknown;
  savePlaybackRate(bookId: string, rate: AudioPlaybackRate): Promise<void>;
  now?: () => number;
  progressIntervalMs?: number;
  loadTimeoutMs?: number;
};

const EMPTY: AudioPlaybackSnapshot = {
  bookId: null,
  phase: "idle",
  trackId: null,
  chapterTitle: null,
  trackIndex: 0,
  trackCount: 0,
  positionSeconds: 0,
  durationSeconds: null,
  globalPositionSeconds: null,
  globalDurationSeconds: null,
  isPlaying: false,
  isBuffering: false,
  playbackRate: DEFAULT_AUDIO_PLAYBACK_RATE,
  playbackRateError: null,
  playbackRatePersistenceError: null,
  error: null,
  persistenceError: null,
};

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function playlistErrorMessage(error: unknown): string | null {
  if (typeof error === "string" && error) return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = error.message;
    if (typeof message === "string" && message) return message;
  }
  return null;
}

function safeDuration(seconds: number): number | null {
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export function clampAudioPosition(position: number, duration: number | null): number {
  const safePosition = Number.isFinite(position) ? Math.max(0, position) : 0;
  return duration === null ? safePosition : Math.min(safePosition, duration);
}

export class AudioPlaybackController {
  private snapshot: AudioPlaybackSnapshot = EMPTY;
  private readonly listeners = new Set<() => void>();
  private session = 0;
  private trackLoad = 0;
  private tracks: AudioFileReference[] = [];
  private currentTrackIndex = 0;
  private playlist: AudioPlaylistPort | null = null;
  private playlistSubscriptions: Subscription[] = [];
  private sources: AudioSourceHandle[] = [];
  private trackSourceErrors = new Map<string, string>();
  private trackPositions = new Map<string, number>();
  private bookMetadata: AudioBookMetadata = { title: "Livre audio", author: null };
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingInitialIndex: number | null = null;
  private restoringTrackLoad: number | null = null;
  private restored = false;
  private restorePosition = 0;
  private restorePlaybackRate: AudioPlaybackRate = DEFAULT_AUDIO_PLAYBACK_RATE;
  private transitioning = false;
  private persistTrackStart = false;
  private finishedTrackId: string | null = null;
  private lastSavedAt = 0;
  private saveQueue: Promise<void> = Promise.resolve();
  private playbackRateSaveQueue: Promise<void> = Promise.resolve();
  private playbackRateSaveVersion = 0;
  private readonly now: () => number;
  private readonly progressIntervalMs: number;
  private readonly loadTimeoutMs: number;

  constructor(private readonly dependencies: AudioPlaybackDependencies) {
    this.now = dependencies.now ?? Date.now;
    this.progressIntervalMs = dependencies.progressIntervalMs ?? 15_000;
    this.loadTimeoutMs = dependencies.loadTimeoutMs ?? 30_000;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  open(
    bookId: string,
    input: AudioFileReference | readonly AudioFileReference[],
    metadata?: AudioBookMetadata,
  ): number {
    const session = ++this.session;
    const previous = this.detachActive();
    this.tracks = sortAudioTracks(Array.isArray(input) ? input : [input]);
    this.currentTrackIndex = 0;
    this.trackSourceErrors.clear();
    this.bookMetadata = metadata ?? { title: "Livre audio", author: null };
    this.restorePosition = 0;
    this.restorePlaybackRate = normalizeAudioPlaybackRate(this.dependencies.getInitialPlaybackRate(bookId));
    this.pendingInitialIndex = null;
    this.restored = false;
    this.restoringTrackLoad = null;
    this.transitioning = false;
    this.persistTrackStart = false;
    this.finishedTrackId = null;
    this.lastSavedAt = this.now();
    if (previous.bookId && previous.trackId) {
      void this.queueSave(
        previous.bookId,
        previous.trackId,
        previous.positionSeconds,
        previous.durationSeconds,
        previous.globalPositionSeconds,
        previous.globalDurationSeconds,
      );
    }
    if (!this.tracks.length) {
      this.publish({
        ...EMPTY,
        bookId,
        phase: "error",
        error: "Ce livre ne contient aucun fichier audio.",
        persistenceError: previous.error,
      });
      return session;
    }

    const bookmark = this.dependencies.getInitialProgress(bookId);
    this.trackPositions = new Map(Object.entries(bookmark.trackPositions ?? {}));
    const bookmarkIndex = bookmark.trackId
      ? this.tracks.findIndex((track) => track.id === bookmark.trackId)
      : 0;
    this.currentTrackIndex = bookmarkIndex >= 0 ? bookmarkIndex : 0;
    const selectedTrackId = this.tracks[this.currentTrackIndex]?.id;
    const savedTrackPosition = selectedTrackId ? this.trackPositions.get(selectedTrackId) : undefined;
    this.restorePosition = bookmark.trackId && bookmarkIndex < 0
      ? 0
      : savedTrackPosition ?? (
        !bookmark.trackId || bookmark.trackId === selectedTrackId
          ? Math.max(0, bookmark.positionSeconds)
          : 0
      );
    if (selectedTrackId && !this.trackPositions.has(selectedTrackId)) {
      this.trackPositions.set(selectedTrackId, this.restorePosition);
    }
    this.publish(this.snapshotForTrack(bookId, this.currentTrackIndex, "loading", this.restorePlaybackRate));
    if (previous.error) this.publish({ ...this.snapshot, persistenceError: previous.error });
    this.loadPlaylist(session, bookId, this.currentTrackIndex);
    return session;
  }

  async close(session: number): Promise<void> {
    if (session !== this.session) return;
    ++this.session;
    ++this.trackLoad;
    this.persistTrackStart = false;
    this.pendingInitialIndex = null;
    const previous = this.detachActive();
    const warning = previous.error ?? this.snapshot.persistenceError;
    this.publish({ ...EMPTY, persistenceError: warning });
    if (previous.bookId && previous.trackId) {
      await this.queueSave(
        previous.bookId,
        previous.trackId,
        previous.positionSeconds,
        previous.durationSeconds,
        previous.globalPositionSeconds,
        previous.globalDurationSeconds,
      );
    }
    await this.saveQueue;
    await this.playbackRateSaveQueue;
  }

  async play(session: number): Promise<void> {
    const playlist = this.activePlaylist(session);
    if (!playlist || this.snapshot.phase !== "ready") return;
    try {
      playlist.play();
    } catch (error) {
      this.failTrack(session, this.trackLoad, messageOf(error, "Impossible de démarrer la lecture audio."));
    }
  }

  pause(session: number): void {
    const playlist = this.activePlaylist(session);
    if (!playlist || this.snapshot.phase !== "ready") return;
    try {
      playlist.pause();
      const bookmark = this.captureProgress(playlist.currentTime, playlist.duration, this.currentTrackIndex);
      if (this.snapshot.bookId && bookmark.trackId) {
        void this.queueSave(this.snapshot.bookId, ...bookmark.args);
      }
    } catch (error) {
      this.failTrack(session, this.trackLoad, messageOf(error, "Impossible de mettre la lecture en pause."));
    }
  }

  setPlaybackRate(session: number, rate: AudioPlaybackRate): void {
    const playlist = this.activePlaylist(session);
    if (!playlist || this.snapshot.phase !== "ready") return;
    try {
      playlist.setPlaybackRate(rate);
    } catch (error) {
      this.publish({
        ...this.snapshot,
        playbackRate: normalizeAudioPlaybackRate(playlist.playbackRate),
        playbackRateError: messageOf(error, "Impossible de modifier la vitesse de lecture."),
      });
      return;
    }
    this.publish({
      ...this.snapshot,
      playbackRate: rate,
      playbackRateError: null,
      playbackRatePersistenceError: null,
    });
    this.restorePlaybackRate = rate;
    if (this.snapshot.bookId) this.queuePlaybackRateSave(session, this.snapshot.bookId, rate);
  }

  async seek(session: number, positionSeconds: number): Promise<void> {
    const playlist = this.activePlaylist(session);
    if (!playlist || this.snapshot.phase !== "ready") return;
    const request = this.trackLoad;
    const target = clampAudioPosition(positionSeconds, this.snapshot.durationSeconds);
    this.publish({ ...this.snapshot, positionSeconds: target });
    try {
      await playlist.seekTo(target);
      if (session !== this.session || request !== this.trackLoad || playlist !== this.playlist) return;
      const bookmark = this.captureProgress(target, playlist.duration, this.currentTrackIndex);
      this.publish({
        ...this.snapshot,
        positionSeconds: target,
        globalPositionSeconds: bookmark.globalPositionSeconds ?? null,
        globalDurationSeconds: bookmark.globalDurationSeconds ?? null,
      });
      if (this.snapshot.bookId && bookmark.trackId) {
        await this.queueSave(this.snapshot.bookId, ...bookmark.args);
      }
    } catch (error) {
      this.failTrack(session, request, messageOf(error, "Impossible de déplacer la position de lecture."));
    }
  }

  skip(session: number, seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    void this.seek(session, this.snapshot.positionSeconds + seconds);
  }

  skipTrack(session: number, offset: -1 | 1): void {
    const playlist = this.activePlaylist(session);
    if (!playlist || this.tracks.length < 2 || this.transitioning) return;
    const target = this.currentTrackIndex + offset;
    if (target < 0) {
      if (this.snapshot.phase === "ready") void this.seek(session, 0);
      return;
    }
    if (target >= this.tracks.length) return;
    const previousIndex = this.currentTrackIndex;
    this.saveCurrentTrack(previousIndex);
    const request = this.beginTrackLoad(session, target);
    try {
      if (offset < 0) playlist.previous();
      else playlist.next();
      this.onStatus(session, playlist.currentStatus);
    } catch (error) {
      this.failTrack(session, request, messageOf(error, "Impossible de changer de chapitre."));
    }
  }

  private snapshotForTrack(
    bookId: string,
    index: number,
    phase: AudioPlaybackPhase,
    playbackRate: AudioPlaybackRate = this.snapshot.playbackRate,
  ): AudioPlaybackSnapshot {
    const track = this.tracks[index];
    return {
      ...EMPTY,
      bookId,
      phase,
      trackId: track?.id ?? null,
      chapterTitle: track?.chapterTitle || track?.name?.replace(/\.[^.]+$/, "") || `Chapitre ${index + 1}`,
      trackIndex: index,
      trackCount: this.tracks.length,
      durationSeconds: safeDuration(track?.durationSeconds ?? 0),
      playbackRate,
      isBuffering: phase === "loading",
    };
  }

  private loadPlaylist(session: number, bookId: string, index: number): void {
    const request = ++this.trackLoad;
    this.transitioning = true;
    this.persistTrackStart = false;
    this.pendingInitialIndex = index > 0 ? index : null;
    this.restored = false;
    this.restoringTrackLoad = null;
    this.startLoadTimer(session, request);
    void this.initializePlaylist(session, request, bookId, index);
  }

  private async initializePlaylist(session: number, request: number, bookId: string, index: number): Promise<void> {
    let resolvedSources: AudioSourceHandle[] = [];
    try {
      await this.dependencies.prepare();
      if (session !== this.session || request !== this.trackLoad) return;
      for (const track of this.tracks) {
        const source = await this.dependencies.resolveSource(track);
        resolvedSources.push(source);
        if (source.error) this.trackSourceErrors.set(track.id, source.error);
        if (session !== this.session || request !== this.trackLoad) {
          this.releaseSources(resolvedSources);
          return;
        }
      }

      this.sources = resolvedSources;
      resolvedSources = [];
      const playlist = this.dependencies.createPlaylist(this.sources.map((source) => source.uri));
      this.playlist = playlist;
      if (this.restorePlaybackRate !== DEFAULT_AUDIO_PLAYBACK_RATE) {
        playlist.setPlaybackRate(this.restorePlaybackRate);
      }
      this.playlistSubscriptions = [
        playlist.addStatusListener((status) => this.onStatus(session, status)),
        playlist.addTrackChangedListener((change) => this.onTrackChanged(session, change)),
      ];
      playlist.setActiveForLockScreen(true, this.lockScreenMetadata(index), {
        showNextTrack: this.tracks.length > 1,
        showPreviousTrack: this.tracks.length > 1,
      });
      if (index > 0) playlist.skipTo(index);
      this.onStatus(session, playlist.currentStatus);
    } catch (error) {
      this.releaseSources(resolvedSources);
      this.failInitialization(session, request, messageOf(error, "Impossible d’ouvrir ce fichier audio."));
    }
  }

  private lockScreenMetadata(index: number): AudioLockScreenMetadata {
    const track = this.tracks[index];
    return {
      title: track?.chapterTitle || track?.name?.replace(/\.[^.]+$/, "") || `Chapitre ${index + 1}`,
      artist: this.bookMetadata.author ?? undefined,
      albumTitle: this.bookMetadata.title,
      artworkUrl: this.bookMetadata.artworkUrl,
    };
  }

  private onTrackChanged(session: number, change: AudioTrackChange): void {
    if (session !== this.session || change.currentIndex < 0 || change.currentIndex >= this.tracks.length) return;
    if (this.pendingInitialIndex !== null && change.currentIndex === this.pendingInitialIndex) {
      this.pendingInitialIndex = null;
      this.currentTrackIndex = change.currentIndex;
      this.onStatus(session, this.playlist?.currentStatus);
      return;
    }
    if (change.currentIndex === this.currentTrackIndex) return;
    const previousIndex = this.snapshot.trackIndex;
    this.saveCurrentTrack(previousIndex, change.previousIndex);
    const request = this.beginTrackLoad(session, change.currentIndex);
    try {
      this.playlist?.updateLockScreenMetadata(this.lockScreenMetadata(change.currentIndex));
    } catch (error) {
      this.publish({
        ...this.snapshot,
        persistenceError: messageOf(error, "Les informations du chapitre n’ont pas pu être mises à jour."),
      });
    }
    const sourceError = this.trackSourceErrors.get(this.tracks[change.currentIndex]?.id ?? "");
    if (sourceError) {
      this.failTrack(session, request, sourceError);
      return;
    }
    this.onStatus(session, this.playlist?.currentStatus);
  }

  private beginTrackLoad(session: number, index: number): number {
    const bookId = this.snapshot.bookId;
    if (!bookId) return this.trackLoad;
    const request = ++this.trackLoad;
    this.currentTrackIndex = index;
    const trackId = this.tracks[index]?.id;
    this.restorePosition = trackId ? this.trackPositions.get(trackId) ?? 0 : 0;
    this.restored = false;
    this.restoringTrackLoad = null;
    this.pendingInitialIndex = null;
    this.finishedTrackId = null;
    this.transitioning = true;
    this.persistTrackStart = true;
    this.startLoadTimer(session, request);
    this.publish({
      ...this.snapshotForTrack(bookId, index, "loading", this.snapshot.playbackRate),
      persistenceError: this.snapshot.persistenceError,
      playbackRatePersistenceError: this.snapshot.playbackRatePersistenceError,
    });
    return request;
  }

  private startLoadTimer(session: number, request: number): void {
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(
      () => this.failTrack(session, request, "Le chargement audio prend trop de temps. Vérifiez le fichier et réessayez."),
      this.loadTimeoutMs,
    );
  }

  private onStatus(session: number, status: AudioPlaylistStatus | undefined): void {
    if (session !== this.session || !status || !this.playlist) return;
    if (this.pendingInitialIndex !== null) {
      if (status.currentIndex !== this.pendingInitialIndex) return;
      this.pendingInitialIndex = null;
    }
    if (status.currentIndex !== this.currentTrackIndex) {
      this.onTrackChanged(session, {
        previousIndex: this.currentTrackIndex,
        currentIndex: status.currentIndex,
      });
      if (session !== this.session || status.currentIndex !== this.currentTrackIndex) return;
    }
    if (this.snapshot.phase === "error" && this.snapshot.trackIndex === this.currentTrackIndex) return;
    const request = this.trackLoad;
    const engineError = playlistErrorMessage(status.error);
    if (engineError) {
      this.failTrack(session, request, engineError);
      return;
    }
    const track = this.tracks[this.currentTrackIndex];
    const sourceError = track ? this.trackSourceErrors.get(track.id) : null;
    if (sourceError) {
      this.failTrack(session, request, sourceError);
      return;
    }
    if (this.snapshot.phase === "error") return;

    const duration = safeDuration(status.duration) ?? safeDuration(track?.durationSeconds ?? 0);
    if (!status.isLoaded) {
      this.publish({
        ...this.snapshot,
        isBuffering: status.isBuffering,
        isPlaying: status.playing,
      });
      return;
    }
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = null;

    if (!this.restored) {
      this.restored = true;
      const target = clampAudioPosition(this.restorePosition, duration);
      if (target > 0.05 && Math.abs(target - status.currentTime) > 0.5) {
        this.restoringTrackLoad = request;
        this.publish({
          ...this.snapshot,
          positionSeconds: target,
          durationSeconds: duration,
          isBuffering: status.isBuffering,
        });
        const playlist = this.playlist;
        void playlist.seekTo(target).then(
          () => {
            if (session !== this.session || request !== this.trackLoad || playlist !== this.playlist) return;
            this.restoringTrackLoad = null;
            this.onStatus(session, playlist.currentStatus);
          },
          (error: unknown) => this.failTrack(session, request, messageOf(error, "Impossible de restaurer la position audio.")),
        );
        return;
      }
    }

    if (this.restoringTrackLoad === request) {
      this.publish({ ...this.snapshot, durationSeconds: duration, isBuffering: status.isBuffering });
      return;
    }

    this.rememberDuration(session, request, this.currentTrackIndex, duration);
    const position = clampAudioPosition(status.currentTime, duration);
    const bookmark = this.captureProgress(position, duration ?? 0, this.currentTrackIndex);
    this.transitioning = false;
    this.publish({
      ...this.snapshot,
      phase: "ready",
      positionSeconds: position,
      durationSeconds: duration,
      globalPositionSeconds: bookmark.globalPositionSeconds ?? null,
      globalDurationSeconds: bookmark.globalDurationSeconds ?? null,
      isPlaying: status.playing,
      isBuffering: status.isBuffering,
      playbackRate: normalizeAudioPlaybackRate(status.playbackRate),
      error: null,
    });

    if (this.persistTrackStart && this.snapshot.bookId && bookmark.trackId) {
      this.persistTrackStart = false;
      void this.queueSave(this.snapshot.bookId, ...bookmark.args);
    }

    const reachedFinalTrack = this.currentTrackIndex === this.tracks.length - 1;
    const ended = status.didJustFinish ||
      (reachedFinalTrack && !status.playing && duration !== null && position >= duration - 0.25);
    if (ended && this.finishedTrackId !== track?.id && this.snapshot.bookId && track) {
      this.finishedTrackId = track.id;
      const finalBookmark = this.captureProgress(duration ?? position, duration ?? 0, this.currentTrackIndex);
      void this.queueSave(this.snapshot.bookId, ...finalBookmark.args);
    } else if (status.playing && this.snapshot.bookId && this.now() - this.lastSavedAt >= this.progressIntervalMs) {
      void this.queueSave(this.snapshot.bookId, ...bookmark.args);
    }
  }

  private rememberDuration(session: number, request: number, index: number, duration: number | null): void {
    const track = this.tracks[index];
    const bookId = this.snapshot.bookId;
    if (!duration || !track || !bookId) return;
    if (track.durationSeconds !== undefined && Math.abs(track.durationSeconds - duration) < 1) return;
    this.tracks[index] = { ...track, durationSeconds: duration };
    void this.dependencies.saveTrackDuration(bookId, track.id, duration).catch((error: unknown) => {
      if (session !== this.session || request !== this.trackLoad) return;
      this.publish({
        ...this.snapshot,
        persistenceError: messageOf(error, "La durée du chapitre n’a pas pu être enregistrée."),
      });
    });
  }

  private saveCurrentTrack(index: number, preferredIndex = index): void {
    const bookId = this.snapshot.bookId;
    if (!bookId) return;
    const trackIndex = this.tracks[preferredIndex] ? preferredIndex : index;
    const bookmark = this.captureProgress(
      this.snapshot.positionSeconds,
      this.snapshot.durationSeconds ?? 0,
      trackIndex,
    );
    if (bookmark.trackId) void this.queueSave(bookId, ...bookmark.args);
  }

  private captureProgress(position: number, currentDuration: number, index: number): {
    trackId: string | null;
    globalPositionSeconds: number | undefined;
    globalDurationSeconds: number | undefined;
    args: [string, number, number | undefined, number | undefined, number | undefined];
  } {
    const track = this.tracks[index];
    const trackId = track?.id ?? null;
    const trackDuration = safeDuration(currentDuration) ?? safeDuration(track?.durationSeconds ?? 0);
    const durations = this.tracks.map((item, trackIndex) =>
      trackIndex === index ? trackDuration : safeDuration(item.durationSeconds ?? 0),
    );
    const globalDurationSeconds = durations.every((item): item is number => item !== null)
      ? durations.reduce<number>((sum, item) => sum + (item ?? 0), 0)
      : undefined;
    const globalPositionSeconds = globalDurationSeconds === undefined
      ? undefined
      : durations.slice(0, index).reduce<number>((sum, item) => sum + (item ?? 0), 0) +
        clampAudioPosition(position, trackDuration);
    return {
      trackId,
      globalPositionSeconds,
      globalDurationSeconds,
      args: [
        trackId ?? "",
        clampAudioPosition(position, trackDuration),
        trackDuration ?? undefined,
        globalPositionSeconds,
        globalDurationSeconds,
      ],
    };
  }

  private failInitialization(session: number, request: number, error: string): void {
    if (session !== this.session || request !== this.trackLoad) return;
    ++this.trackLoad;
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = null;
    const cleanupError = this.detachPlaylist();
    this.transitioning = false;
    this.pendingInitialIndex = null;
    this.publish({
      ...this.snapshot,
      phase: "error",
      isPlaying: false,
      isBuffering: false,
      error,
      persistenceError: cleanupError ?? this.snapshot.persistenceError,
    });
  }

  private failTrack(session: number, request: number, error: string): void {
    if (session !== this.session || request !== this.trackLoad) return;
    ++this.trackLoad;
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = null;
    this.restoringTrackLoad = null;
    this.transitioning = false;
    this.persistTrackStart = false;
    this.publish({
      ...this.snapshot,
      phase: "error",
      isPlaying: false,
      isBuffering: false,
      error,
    });
    try {
      this.playlist?.pause();
    } catch (pauseError) {
      this.publish({
        ...this.snapshot,
        persistenceError: messageOf(pauseError, "Impossible d’arrêter le chapitre défectueux."),
      });
    }
    const track = this.tracks[this.currentTrackIndex];
    if (this.snapshot.bookId && track) {
      const bookmark = this.captureProgress(
        this.playlist?.currentTime ?? this.snapshot.positionSeconds,
        this.playlist?.duration ?? this.snapshot.durationSeconds ?? 0,
        this.currentTrackIndex,
      );
      void this.queueSave(this.snapshot.bookId, ...bookmark.args);
    }
  }

  private async queueSave(
    bookId: string,
    trackId: string,
    positionSeconds: number,
    durationSeconds: number | undefined,
    globalPositionSeconds: number | undefined,
    globalDurationSeconds: number | undefined,
  ): Promise<void> {
    if (!trackId) return;
    if (this.snapshot.bookId === bookId) this.trackPositions.set(trackId, positionSeconds);
    this.lastSavedAt = this.now();
    this.saveQueue = this.saveQueue
      .then(() => this.dependencies.saveProgress(
        bookId,
        trackId,
        positionSeconds,
        durationSeconds,
        globalPositionSeconds,
        globalDurationSeconds,
      ))
      .catch((error: unknown) => {
        this.publish({
          ...this.snapshot,
          persistenceError: messageOf(error, "La progression audio n’a pas pu être enregistrée."),
        });
      });
    await this.saveQueue;
  }

  private queuePlaybackRateSave(session: number, bookId: string, rate: AudioPlaybackRate): void {
    const version = ++this.playbackRateSaveVersion;
    this.playbackRateSaveQueue = this.playbackRateSaveQueue
      .then(() => this.dependencies.savePlaybackRate(bookId, rate))
      .catch((error: unknown) => {
        if (version !== this.playbackRateSaveVersion || session !== this.session) return;
        this.publish({
          ...this.snapshot,
          playbackRatePersistenceError: messageOf(error, "La vitesse de lecture n’a pas pu être enregistrée."),
        });
      });
  }

  private activePlaylist(session: number): AudioPlaylistPort | null {
    return session === this.session ? this.playlist : null;
  }

  private detachPlaylist(): string | null {
    const errors: string[] = [];
    for (const subscription of this.playlistSubscriptions) {
      try {
        subscription.remove();
      } catch (error) {
        errors.push(messageOf(error, "Impossible de libérer l’écouteur audio."));
      }
    }
    this.playlistSubscriptions = [];
    const playlist = this.playlist;
    this.playlist = null;
    try {
      playlist?.clearLockScreenControls();
    } catch (error) {
      errors.push(messageOf(error, "Impossible de retirer les commandes multimédias."));
    }
    try {
      playlist?.pause();
    } catch (error) {
      errors.push(messageOf(error, "Impossible d’arrêter la lecture audio."));
    }
    try {
      playlist?.destroy();
    } catch (error) {
      errors.push(messageOf(error, "Impossible de libérer la playlist audio."));
    }
    this.releaseSources(this.sources);
    this.sources = [];
    this.trackSourceErrors.clear();
    return errors.length ? errors.join(" ") : null;
  }

  private releaseSources(sources: AudioSourceHandle[]): void {
    for (const source of sources) {
      try {
        source.release();
      } catch (error) {
        this.publish({
          ...this.snapshot,
          persistenceError: messageOf(error, "Impossible de libérer une source audio."),
        });
      }
    }
  }

  private detachActive(): {
    bookId: string | null;
    trackId: string | null;
    positionSeconds: number;
    durationSeconds: number | undefined;
    globalPositionSeconds: number | undefined;
    globalDurationSeconds: number | undefined;
    error: string | null;
  } {
    const playlist = this.playlist;
    const index = playlist && playlist.currentIndex >= 0 && playlist.currentIndex < this.tracks.length
      ? playlist.currentIndex
      : this.currentTrackIndex;
    if (this.snapshot.trackId && this.snapshot.trackIndex !== index) {
      this.saveCurrentTrack(this.snapshot.trackIndex);
    }
    const sameTrack = this.snapshot.trackId === this.tracks[index]?.id;
    const bookmark = this.captureProgress(
      sameTrack ? this.snapshot.positionSeconds : playlist?.currentTime ?? this.snapshot.positionSeconds,
      sameTrack
        ? this.snapshot.durationSeconds ?? 0
        : playlist?.duration ?? this.snapshot.durationSeconds ?? 0,
      index,
    );
    const bookId = this.snapshot.bookId;
    const trackId = this.tracks[index]?.id ?? this.snapshot.trackId;
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = null;
    this.restoringTrackLoad = null;
    const error = this.detachPlaylist();
    return {
      bookId,
      trackId,
      positionSeconds: bookmark.args[1],
      durationSeconds: bookmark.args[2],
      globalPositionSeconds: bookmark.globalPositionSeconds,
      globalDurationSeconds: bookmark.globalDurationSeconds,
      error,
    };
  }

  private publish(snapshot: AudioPlaybackSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}
