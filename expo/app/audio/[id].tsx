import { Host, Slider } from "@expo/ui";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadge, ProgressBar } from "@/components/lectoria/Book";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { T } from "@/components/lectoria/T";
import { audioPlayback } from "@/lib/audio-service";
import {
  AUDIO_PLAYBACK_RATES,
  formatAudioPlaybackRate,
  formatAudioTime,
  isAudio,
  normalizeAudioPlaybackRate,
} from "@/lib/catalog";
import { sortAudioTracks } from "@/lib/audio-chapters";
import { resolveStored } from "@/lib/import/device";
import { markOpened, retryLibraryStorage, useLibrary } from "@/lib/library";

export default function AudioPlayerScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useLibrary();
  const book = library.books.find((entry) => entry.id === id);
  const playback = useSyncExternalStore(audioPlayback.subscribe, audioPlayback.getSnapshot, audioPlayback.getSnapshot);
  const sessionRef = useRef<number | null>(null);
  const scrubTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [scrubPosition, setScrubPosition] = useState<number | null>(null);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);

  const audioFiles = sortAudioTracks(book?.files.filter((file) => isAudio(file.format)) ?? []);
  const audioTracksRef = useRef(audioFiles);
  audioTracksRef.current = audioFiles;
  const trackKey = audioFiles
    .map((file) => `${file.id}:${file.format}:${file.uri ?? ""}:${file.availability}:${file.order ?? ""}:${file.chapterTitle ?? ""}`)
    .join("|");
  const bookId = book?.id;

  useEffect(() => {
    if (!bookId || !audioTracksRef.current.length) return;
    markOpened(bookId);
    const session = audioPlayback.open(bookId, audioTracksRef.current, {
      title: book?.title ?? "Livre audio",
      author: book?.author ?? null,
      artworkUrl: book?.cover && !book.cover.startsWith("sample:") ? resolveStored(book.cover) : undefined,
    });
    sessionRef.current = session;
    setScrubPosition(null);
    setSpeedMenuOpen(false);
    return () => {
      if (sessionRef.current === session) sessionRef.current = null;
      if (scrubTimer.current) clearTimeout(scrubTimer.current);
      scrubTimer.current = null;
      void audioPlayback.close(session);
    };
  }, [bookId, book?.author, book?.cover, book?.title, trackKey]);

  const back = () => {
    if (router.canGoBack()) router.back();
    else if (bookId) router.replace({ pathname: "/book/[id]", params: { id: bookId } });
    else router.replace("/library");
  };

  if (!library.ready) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin">
        <ActivityIndicator />
        <T variant="body">{library.storageError ? "La bibliothèque n’a pas pu être chargée." : "Chargement de la bibliothèque…"}</T>
        {library.storageError ? (
          <>
            <T variant="caption" className="text-center text-destructive" selectable>
              {library.storageError}
            </T>
            <NBButton label="Réessayer" tone="card" onPress={() => void retryLibraryStorage()} />
          </>
        ) : null}
      </View>
    );
  }

  if (!book) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin">
        <T variant="title" className="text-center" accessibilityRole="header">
          Ce livre n’est plus dans la bibliothèque
        </T>
        <NBButton label="Retour à la bibliothèque" tone="card" onPress={back} />
      </View>
    );
  }

  const current = playback.bookId === bookId ? playback : null;
  const audioFile = audioFiles.find((file) => file.id === current?.trackId) ?? audioFiles[0];
  const fileError = !audioFile
    ? "Ce livre ne contient aucun fichier audio."
    : audioFile.availability === "example"
      ? "Cet exemple n’inclut pas de fichier audio lisible."
      : null;
  const loading = !fileError && (!current || current.phase === "loading");
  const ready = current?.phase === "ready";
  const error = fileError ?? current?.error;
  const duration = current?.durationSeconds ?? null;
  const position = scrubPosition ?? current?.positionSeconds ?? 0;
  const playbackRate = current?.playbackRate ?? normalizeAudioPlaybackRate(book.audioPlaybackRate);
  const coverWidth = Math.min(232, Math.max(160, width - 72));

  const retry = () => {
    if (!bookId || !audioTracksRef.current.length) return;
    sessionRef.current = audioPlayback.open(bookId, audioTracksRef.current, {
      title: book.title,
      author: book.author,
      artworkUrl: book.cover && !book.cover.startsWith("sample:") ? resolveStored(book.cover) : undefined,
    });
  };

  const changePosition = (value: number) => {
    const session = sessionRef.current;
    if (!session) return;
    setScrubPosition(value);
    if (scrubTimer.current) clearTimeout(scrubTimer.current);
    scrubTimer.current = setTimeout(() => {
      scrubTimer.current = null;
      setScrubPosition(null);
      void audioPlayback.seek(session, value);
    }, 180);
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingHorizontal: 20,
        paddingBottom: insets.bottom + 32,
        gap: 24,
      }}
    >
      <View className="flex-row items-center justify-between">
        <IconButton icon="chevron.left" label="Retour à la fiche du livre" onPress={back} />
        <T variant="heading">Lecteur audio</T>
        <View className="h-[44px] w-[44px]" />
      </View>

      <View className="items-center gap-item">
        <BookCover book={book} width={coverWidth} lift />
        <View className="items-center gap-inline">
          <T variant="title" className="text-center" accessibilityRole="header">
            {book.title}
          </T>
          <T variant="body" className="text-center text-muted-foreground">
            {book.author ?? "Auteur inconnu"}
          </T>
          {audioFile ? <FormatBadge format={audioFile.format} /> : null}
          {current?.chapterTitle ? (
            <>
              <T variant="heading" className="text-center">{current.chapterTitle}</T>
              <T variant="caption">Chapitre {current.trackIndex + 1} sur {current.trackCount}</T>
            </>
          ) : null}
        </View>
      </View>

      <Block className="gap-stack p-inset">
        {current?.globalDurationSeconds ? (
          <View className="gap-stack">
            <View className="flex-row items-center justify-between">
              <T variant="strong" className="tabular-nums">{formatAudioTime(current.globalPositionSeconds ?? 0)}</T>
              <T variant="caption" className="tabular-nums">{formatAudioTime(current.globalDurationSeconds)}</T>
            </View>
            <ProgressBar
              value={(current.globalPositionSeconds ?? 0) / current.globalDurationSeconds}
              tone="teal"
              label="Progression globale du livre audio"
            />
          </View>
        ) : null}
        <View className="flex-row items-center justify-between">
          <T variant="strong" className="tabular-nums">
            {formatAudioTime(position)}
          </T>
          <T variant="caption" className="tabular-nums">
            {duration === null ? "Durée inconnue" : formatAudioTime(duration)}
          </T>
        </View>
        <Host style={{ width: "100%", height: 48 }}>
          <Slider
            value={position}
            min={0}
            max={duration ?? 1}
            step={1}
            disabled={!ready || duration === null}
            onValueChange={changePosition}
            testID="audio-seek-slider"
          />
        </Host>
        <View className="items-center gap-inline">
          <Block
            tone="card"
            corner="control"
            depth={2}
            className="min-h-[44px] min-w-[58px] items-center justify-center px-stack"
            onPress={() => setSpeedMenuOpen((open) => !open)}
            disabled={!ready}
            accessibilityLabel={`Vitesse de lecture ${formatAudioPlaybackRate(playbackRate)}`}
          >
            <T variant="strong">{formatAudioPlaybackRate(playbackRate)}</T>
          </Block>
          {speedMenuOpen ? (
            <View className="w-full flex-row flex-wrap justify-center gap-inline">
              {AUDIO_PLAYBACK_RATES.map((rate) => (
                <Block
                  key={rate}
                  tone={rate === playbackRate ? "sun" : "card"}
                  corner="control"
                  depth={2}
                  className="min-h-[40px] min-w-[58px] items-center justify-center px-stack"
                  onPress={() => {
                    if (sessionRef.current) audioPlayback.setPlaybackRate(sessionRef.current, rate);
                    setSpeedMenuOpen(false);
                  }}
                  disabled={!ready}
                  accessibilityLabel={`Vitesse ${formatAudioPlaybackRate(rate)}${rate === playbackRate ? ", sélectionnée" : ""}`}
                >
                  <T variant={rate === playbackRate ? "strong" : "body"}>{formatAudioPlaybackRate(rate)}</T>
                </Block>
              ))}
            </View>
          ) : null}
        </View>
        <View className="flex-row items-center justify-between gap-stack">
          <IconButton
            icon="backward.end.fill"
            label="Chapitre précédent"
            onPress={() => {
              if (sessionRef.current) audioPlayback.skipTrack(sessionRef.current, -1);
            }}
            disabled={!current || current.trackCount < 2 || current.phase === "loading"}
          />
          <T variant="strong" className="flex-1 text-center" numberOfLines={1}>
            {current?.chapterTitle ?? "Chapitre"}
          </T>
          <IconButton
            icon="forward.end.fill"
            label="Chapitre suivant"
            onPress={() => {
              if (sessionRef.current) audioPlayback.skipTrack(sessionRef.current, 1);
            }}
            disabled={!current || current.trackCount < 2 || current.trackIndex >= current.trackCount - 1 || current.phase === "loading"}
          />
        </View>
        <View className="flex-row items-center gap-stack">
          <IconButton
            icon="backward"
            label="Reculer de 15 secondes"
            onPress={() => {
              if (sessionRef.current) audioPlayback.skip(sessionRef.current, -15);
            }}
            disabled={!ready}
          />
          <NBButton
            label={current?.isPlaying ? "Pause" : "Lire"}
            icon={current?.isPlaying ? "pause.fill" : "play.fill"}
            tone="sun"
            outerClassName="flex-1"
            disabled={!ready}
            loading={loading}
            onPress={() => {
              const session = sessionRef.current;
              if (!session) return;
              if (current?.isPlaying) audioPlayback.pause(session);
              else void audioPlayback.play(session);
            }}
          />
          <IconButton
            icon="forward"
            label="Avancer de 30 secondes"
            onPress={() => {
              if (sessionRef.current) audioPlayback.skip(sessionRef.current, 30);
            }}
            disabled={!ready}
          />
        </View>
        <View className="flex-row justify-between px-stack">
          <T variant="caption">−15 s</T>
          <T variant="caption">+30 s</T>
        </View>
      </Block>

      {loading ? (
        <View className="flex-row items-center justify-center gap-stack">
          <ActivityIndicator />
          <T variant="body">Préparation du fichier audio…</T>
        </View>
      ) : null}

      {error ? (
        <Block tone="tangerine" className="gap-stack p-inset">
          <T variant="strong" accessibilityRole="alert" selectable>
            {error}
          </T>
          {audioFile?.availability !== "example" ? <NBButton label="Réessayer" tone="card" onPress={retry} /> : null}
          <NBButton label="Retour à la fiche" tone="card" onPress={back} />
        </Block>
      ) : null}

      {current?.persistenceError ? (
        <T variant="caption" className="text-destructive" selectable>
          {current.persistenceError}
        </T>
      ) : null}
      {current?.playbackRateError ? (
        <T variant="caption" className="text-destructive" selectable>
          {current.playbackRateError}
        </T>
      ) : null}
      {current?.playbackRatePersistenceError ? (
        <T variant="caption" className="text-destructive" selectable>
          {current.playbackRatePersistenceError}
        </T>
      ) : null}
    </ScrollView>
  );
}
