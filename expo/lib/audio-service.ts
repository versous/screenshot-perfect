import { createAudioPlaylist, setAudioModeAsync } from "expo-audio";

import type { AudioPlaylistPort } from "./audio-playback";
import { AudioPlaybackController } from "./audio-playback";
import type { AudioPlaybackRate } from "./catalog";
import { openStoredAudio } from "./import/device";
import {
  getAudioBookmark,
  getAudioPlaybackRate,
  setAudioPlaybackRate,
  setAudioProgress,
  setAudioTrackDuration,
} from "./library";

function createPlaylist(sourceUris: readonly string[]): AudioPlaylistPort {
  const playlist = createAudioPlaylist({
    sources: sourceUris.map((uri) => ({ uri })),
    updateInterval: 1000,
    loop: "none",
  });
  return {
    get currentIndex() {
      return playlist.currentIndex;
    },
    get currentTime() {
      return playlist.currentTime;
    },
    get duration() {
      return playlist.duration;
    },
    get playing() {
      return playlist.playing;
    },
    get playbackRate() {
      return playlist.playbackRate;
    },
    get currentStatus() {
      return playlist.currentStatus;
    },
    addStatusListener: (listener) => playlist.addListener("playlistStatusUpdate", listener),
    addTrackChangedListener: (listener) => playlist.addListener("trackChanged", listener),
    play: () => playlist.play(),
    pause: () => playlist.pause(),
    next: () => playlist.next(),
    previous: () => playlist.previous(),
    skipTo: (index) => playlist.skipTo(index),
    seekTo: (seconds) => playlist.seekTo(seconds),
    setPlaybackRate: (rate: AudioPlaybackRate) => {
      playlist.playbackRate = rate;
    },
    setActiveForLockScreen: (active, metadata, options) =>
      playlist.setActiveForLockScreen(active, metadata, options),
    updateLockScreenMetadata: (metadata) => playlist.updateLockScreenMetadata(metadata),
    clearLockScreenControls: () => playlist.clearLockScreenControls(),
    destroy: () => playlist.destroy(),
  };
}

export const audioPlayback = new AudioPlaybackController({
  prepare: () => setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: "doNotMix",
  }),
  resolveSource: (file) => openStoredAudio(file.uri, file.format, { allowMissing: true }),
  createPlaylist,
  getInitialProgress: getAudioBookmark,
  saveProgress: (bookId, trackId, position, duration, globalPosition, globalDuration) =>
    setAudioProgress(bookId, position, duration, trackId, globalPosition, globalDuration),
  saveTrackDuration: setAudioTrackDuration,
  getInitialPlaybackRate: getAudioPlaybackRate,
  savePlaybackRate: setAudioPlaybackRate,
});
