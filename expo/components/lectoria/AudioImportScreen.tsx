import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover } from "@/components/lectoria/Book";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { T } from "@/components/lectoria/T";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { chapterTitleFromFilename, sortAudioPicks, sortAudioTracks } from "@/lib/audio-chapters";
import { isAudio, sizeLabel, type Format } from "@/lib/catalog";
import {
  addAudioBook,
  newId,
  saveAudioTrackChanges,
  useLibrary,
  type AudioTrackChange,
  type NewAudioTrack,
} from "@/lib/library";
import {
  canPick,
  discardCover,
  discardPicked,
  forget,
  keep,
  pickFile,
  pickFiles,
  readBytes,
  readPrefix,
  stageCover,
  type Picked,
  type StagedCover,
} from "@/lib/import/device";
import { validateFileHeader } from "@/lib/import/inspect";
import { checkFile, findDuplicate } from "@/lib/import/rules";
import { readable } from "@/lib/layout";

type ChapterDraft = {
  id: string;
  name: string;
  format: Extract<Format, "MP3" | "M4A" | "M4B" | "WAV" | "AAC">;
  size: number;
  chapterTitle: string;
  source?: Picked;
  durationSeconds?: number;
};
type Phase = "idle" | "picking" | "copying" | "saving";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Une erreur inattendue a interrompu l’opération.";
}

export function AudioImportScreen() {
  const insets = useSafeAreaInsets();
  const { bookId: routeBookId } = useLocalSearchParams<{ bookId?: string }>();
  const bookId = Array.isArray(routeBookId) ? routeBookId[0] : routeBookId;
  const library = useLibrary();
  const toast = useToast();
  const book = library.books.find((entry) => entry.id === bookId);
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [cover, setCover] = useState<StagedCover | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [copyProgress, setCopyProgress] = useState({ copied: 0, total: 0 });
  const pickedFiles = useRef(new Map<string, Picked>());
  const coverRef = useRef<StagedCover | null>(null);
  const controller = useRef<AbortController | null>(null);
  const active = useRef(true);
  const initializedFor = useRef<string | null>(null);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      controller.current?.abort();
      for (const picked of pickedFiles.current.values()) discardPicked(picked);
      pickedFiles.current.clear();
      discardCover(coverRef.current);
    };
  }, []);

  useEffect(() => {
    if (!bookId || !book || initializedFor.current === bookId) return;
    initializedFor.current = bookId;
    setTitle(book.title);
    setAuthor(book.author ?? "");
    setChapters(
      sortAudioTracks(book.files)
        .map((file) => ({
          id: file.id,
          name: file.name,
          format: file.format as ChapterDraft["format"],
          size: file.size,
          chapterTitle: file.chapterTitle || chapterTitleFromFilename(file.name),
          durationSeconds: file.durationSeconds,
        })),
    );
  }, [book, bookId]);

  const back = () => {
    controller.current?.abort();
    if (router.canGoBack()) router.back();
    else if (bookId) router.replace({ pathname: "/book/[id]", params: { id: bookId } });
    else router.replace("/library");
  };

  const chooseChapters = async () => {
    if (!canPick) {
      setError("Le sélecteur de fichiers natif n’est pas disponible dans cette version de l’application.");
      return;
    }
    const operation = new AbortController();
    controller.current = operation;
    setPhase("picking");
    setError(null);
    let staged: Picked[] = [];
    try {
      staged = await pickFiles("audio", true);
      if (!active.current || operation.signal.aborted) {
        for (const picked of staged) discardPicked(picked);
        return;
      }
      if (!staged.length) {
        setPhase("idle");
        return;
      }
      const additions: ChapterDraft[] = [];
      const seen = new Set<string>();
      for (const picked of sortAudioPicks(staged)) {
        const checked = checkFile(picked.name, picked.size, picked.mime);
        if ("problem" in checked) {
          const reason = checked.problem === "tooLarge"
            ? "dépasse la limite de 2 Go"
            : checked.problem === "empty"
              ? "est vide"
              : "n’est pas un format audio pris en charge";
          throw new Error(`« ${picked.name} » ${reason}.`);
        }
        if (!isAudio(checked.format)) {
          throw new Error(`« ${picked.name} » n’est pas un format audio pris en charge. MP4 et vidéo ne sont pas acceptés.`);
        }
        const duplicate = findDuplicate(library.data.files, picked.name, picked.size);
        if (duplicate) {
          const associatedBook = library.books.find((entry) => entry.id === duplicate.bookId);
          throw new Error(`« ${picked.name} » est déjà associé${associatedBook ? ` à « ${associatedBook.title} »` : " à un livre"} dans la bibliothèque.`);
        }
        const duplicateKey = `${picked.name.trim().toLowerCase()}\u0000${picked.size ?? "unknown"}`;
        if (seen.has(duplicateKey)) throw new Error(`« ${picked.name} » a été sélectionné plusieurs fois.`);
        seen.add(duplicateKey);
        validateFileHeader(checked.format, await readPrefix(picked, 16));
        additions.push({
          id: newId(),
          name: picked.name,
          format: checked.format,
          size: picked.size ?? 0,
          chapterTitle: chapterTitleFromFilename(picked.name),
          source: picked,
        });
      }
      if (!active.current || operation.signal.aborted) {
        for (const picked of staged) discardPicked(picked);
        return;
      }
      for (const chapter of additions) {
        if (chapter.source) pickedFiles.current.set(chapter.id, chapter.source);
      }
      setChapters((current) => [...current, ...additions]);
      setPhase("idle");
    } catch (caught) {
      for (const picked of staged) {
        try {
          discardPicked(picked);
        } catch (cleanupError) {
          caught = new AggregateError([caught, cleanupError], "La sélection a échoué et un fichier temporaire n’a pas pu être supprimé.");
        }
      }
      if (!active.current) return;
      setError(messageOf(caught));
      setPhase("idle");
    }
  };

  const chooseCover = async () => {
    const operation = new AbortController();
    controller.current = operation;
    setPhase("picking");
    setError(null);
    let picked: Picked | null = null;
    try {
      picked = await pickFile(true);
      if (!active.current || operation.signal.aborted) {
        discardPicked(picked);
        return;
      }
      if (!picked) {
        setPhase("idle");
        return;
      }
      const extension = picked.name.split(".").pop()?.toLowerCase();
      const mime = picked.mime ?? (extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg");
      if (!mime.startsWith("image/")) throw new Error("Choisissez un fichier image pour la couverture.");
      if ((picked.size ?? 0) > (Platform.OS === "web" ? 250 * 1024 : 5 * 1024 * 1024)) {
        throw new Error(Platform.OS === "web"
          ? "Sur le Web, la couverture doit faire au maximum 250 Ko."
          : "La couverture doit faire au maximum 5 Mo.");
      }
      const bytes = await readBytes(picked);
      const maximum = Platform.OS === "web" ? 250 * 1024 : 5 * 1024 * 1024;
      if (bytes.byteLength > maximum) {
        throw new Error(Platform.OS === "web"
          ? "Sur le Web, la couverture doit faire au maximum 250 Ko."
          : "La couverture doit faire au maximum 5 Mo.");
      }
      discardPicked(picked);
      picked = null;
      const next = await stageCover(bytes, mime);
      if (!active.current || operation.signal.aborted) {
        discardCover(next);
        return;
      }
      discardCover(coverRef.current);
      coverRef.current = next;
      setCover(next);
      setPhase("idle");
    } catch (caught) {
      if (picked) discardPicked(picked);
      if (!active.current) return;
      setError(messageOf(caught));
      setPhase("idle");
    }
  };

  const moveChapter = (index: number, offset: number) => {
    setChapters((current) => {
      const destination = index + offset;
      if (destination < 0 || destination >= current.length) return current;
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  };

  const removeSelectedChapter = (chapter: ChapterDraft) => {
    if (!chapter.source) return;
    setChapters((current) => current.filter((entry) => entry.id !== chapter.id));
    pickedFiles.current.delete(chapter.id);
    discardPicked(chapter.source);
  };

  const confirm = async () => {
    const cleanTitle = title.trim();
    if (!chapters.length) {
      setError("Ajoutez au moins un chapitre audio.");
      return;
    }
    if (!bookId && !cleanTitle) {
      setError("Saisissez le titre du livre.");
      return;
    }
    if (bookId && !book) {
      setError("Ce livre n’est plus dans la bibliothèque.");
      return;
    }
    const operation = new AbortController();
    controller.current = operation;
    setError(null);
    setPhase("copying");
    const additions = chapters.filter((chapter) => !!chapter.source);
    const total = additions.reduce((sum, chapter) => sum + chapter.size, 0);
    setCopyProgress({ copied: 0, total });
    let copied = 0;
    let libraryWriteStarted = false;
    const storedPaths: string[] = [];
    const storedTracks = new Map<string, NewAudioTrack>();
    let coverPath: string | null = null;
    let coverDropped = false;
    try {
      const coverTrackId = additions[0]?.id;
      for (const chapter of additions) {
        const source = chapter.source;
        if (!source) continue;
        const kept = await keep(
          source,
          chapter.id,
          chapter.format.toLowerCase(),
          chapter.id === coverTrackId ? cover : null,
          {
            signal: operation.signal,
            onProgress: (next) => setCopyProgress({ copied: copied + next.copied, total }),
          },
        );
        copied += kept.size;
        storedPaths.push(kept.uri);
        if (kept.cover) {
          coverPath = kept.cover;
          storedPaths.push(kept.cover);
        }
        coverDropped ||= kept.coverDropped;
        storedTracks.set(chapter.id, {
          id: chapter.id,
          format: chapter.format,
          name: chapter.name,
          chapterTitle: chapter.chapterTitle,
          size: kept.size,
          importedAt: Date.now(),
          uri: kept.uri,
          ...(chapter.durationSeconds ? { durationSeconds: chapter.durationSeconds } : {}),
        });
      }
      if (!active.current || operation.signal.aborted) {
        await forget(storedPaths);
        return;
      }
      setPhase("saving");
      const changes: AudioTrackChange[] = chapters.map((chapter) => {
        const newFile = storedTracks.get(chapter.id);
        return {
          id: chapter.id,
          chapterTitle: chapter.chapterTitle,
          ...(newFile ? { newFile } : {}),
        };
      });
      libraryWriteStarted = true;
      if (bookId) {
        await saveAudioTrackChanges(bookId, changes);
      } else {
        await addAudioBook({
          id: newId(),
          title: cleanTitle,
          author: author.trim() || null,
          category: null,
          description: null,
          cover: coverPath,
          tracks: changes.flatMap((change) => change.newFile ? [change.newFile] : []),
        });
      }
      if (!active.current) return;
      for (const picked of pickedFiles.current.values()) {
        try {
          discardPicked(picked);
        } catch (cleanupError) {
          toast.show({ message: `Les chapitres sont enregistrés, mais un fichier temporaire n’a pas pu être supprimé : ${messageOf(cleanupError)}` });
        }
      }
      pickedFiles.current.clear();
      discardCover(coverRef.current);
      coverRef.current = null;
      if (coverDropped) toast.show({ message: "Le livre a été ajouté sans sa couverture, trop volumineuse pour le Web." });
      if (bookId) router.replace({ pathname: "/book/[id]", params: { id: bookId } });
      else router.replace("/library");
    } catch (caught) {
      if (!libraryWriteStarted) {
        try {
          await forget(storedPaths);
        } catch (cleanupError) {
          caught = new AggregateError([caught, cleanupError], "L’ajout a échoué et certains fichiers copiés n’ont pas pu être supprimés.");
        }
      }
      if (!active.current) return;
      if (operation.signal.aborted) setPhase("idle");
      else {
        setError(messageOf(caught));
        setPhase("idle");
      }
    }
  };

  const busy = phase !== "idle";
  if (!library.ready) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background">
        <ActivityIndicator />
        <T variant="body">Chargement de la bibliothèque…</T>
      </View>
    );
  }
  if (bookId && !book) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin">
        <T variant="title" className="text-center">Ce livre n’est plus dans la bibliothèque</T>
        <NBButton label="Retour" tone="card" onPress={back} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center gap-item">
          <IconButton icon="chevron.left" label={bookId ? "Retour à la fiche du livre" : "Retour à la bibliothèque"} onPress={back} />
          <T variant="display" accessibilityRole="header" className="flex-1">
            {bookId ? "Gérer les chapitres" : "Créer un livre audio"}
          </T>
        </View>

        {bookId ? (
          <Block className="gap-stack p-inset">
            <T variant="heading">{book?.title}</T>
            <T variant="caption">Ajoutez des pistes, modifiez leurs noms et réorganisez-les. Les fichiers originaux ne sont pas supprimés.</T>
          </Block>
        ) : (
          <View className="gap-stack pt-group">
            <T variant="body" className="text-muted-foreground">
              Sélectionnez les fichiers d’un même livre audio. Leur ordre numérique sera proposé et pourra être corrigé avant l’import.
            </T>
            <View className="flex-row items-center gap-item">
              {cover ? (
                <Image source={{ uri: cover.preview }} contentFit="cover" className="h-[120px] w-[80px] rounded-control border-2 border-ink" />
              ) : (
                <BookCover book={{ title: title || "Livre audio", author: author || null, cover: null, tone: "teal", formats: ["M4B"] }} width={80} />
              )}
              <View className="flex-1 gap-stack">
                <T variant="strong">Couverture (facultative)</T>
                <NBButton label={cover ? "Changer la couverture" : "Choisir une couverture"} icon="photo" tone="card" disabled={busy} onPress={() => void chooseCover()} />
                {cover ? <NBButton label="Retirer la couverture" tone="card" disabled={busy} onPress={() => {
                  discardCover(coverRef.current);
                  coverRef.current = null;
                  setCover(null);
                }} /> : null}
              </View>
            </View>
            <T variant="strong">Titre du livre</T>
            <Input value={title} onChangeText={setTitle} placeholder="Ex. Les Misérables" accessibilityLabel="Titre du livre audio" editable={!busy} />
            <T variant="strong">Auteur</T>
            <Input value={author} onChangeText={setAuthor} placeholder="Facultatif" accessibilityLabel="Auteur du livre audio" editable={!busy} />
          </View>
        )}

        <View className="gap-stack pt-group">
          <T variant="title" accessibilityRole="header">Chapitres · {chapters.length}</T>
          {chapters.map((chapter, index) => (
            <Block key={chapter.id} className="gap-stack p-inset">
              <View className="flex-row items-center gap-stack">
                <T variant="strong" className="flex-1" numberOfLines={2}>
                  {index + 1}. {chapter.name}
                </T>
                <IconButton icon="chevron.up" label={`Déplacer ${chapter.chapterTitle} vers le haut`} disabled={busy || index === 0} onPress={() => moveChapter(index, -1)} />
                <IconButton icon="chevron.down" label={`Déplacer ${chapter.chapterTitle} vers le bas`} disabled={busy || index === chapters.length - 1} onPress={() => moveChapter(index, 1)} />
                {chapter.source ? <IconButton icon="trash" label={`Retirer ${chapter.name} de la sélection`} disabled={busy} onPress={() => removeSelectedChapter(chapter)} /> : null}
              </View>
              <Input
                value={chapter.chapterTitle}
                onChangeText={(chapterTitle) => setChapters((current) => current.map((entry) =>
                  entry.id === chapter.id ? { ...entry, chapterTitle } : entry,
                ))}
                accessibilityLabel={`Nom du chapitre ${index + 1}`}
                editable={!busy}
              />
              <T variant="caption">{chapter.format} · {sizeLabel(chapter.size)}{chapter.source ? " · À importer" : ""}</T>
            </Block>
          ))}
          <NBButton label="Sélectionner des fichiers audio" icon="folder" tone="tangerine" loading={phase === "picking"} disabled={busy} onPress={() => void chooseChapters()} />
        </View>

        {phase === "copying" ? (
          <View className="gap-stack pt-item">
            <T variant="strong">Copie des chapitres…</T>
            {copyProgress.total > 0 ? (
              <View className="gap-inline">
                <View className="h-3 overflow-hidden rounded-full border-2 border-ink bg-card">
                  <View className="h-full bg-teal" style={{ width: `${Math.min(100, copyProgress.copied / copyProgress.total * 100)}%` }} />
                </View>
                <T variant="caption">{Math.round(copyProgress.copied / copyProgress.total * 100)} %</T>
              </View>
            ) : <ActivityIndicator />}
          </View>
        ) : null}
        {phase === "saving" ? <T variant="strong" className="pt-item">Enregistrement des chapitres…</T> : null}
        {error ? (
          <Block tone="tangerine" className="mt-item p-inset">
            <T variant="body" accessibilityRole="alert" className="text-destructive">{error}</T>
          </Block>
        ) : null}
        <View className="gap-item pt-group">
          <NBButton label={bookId ? "Enregistrer les chapitres" : "Créer le livre audio"} icon="checkmark" tone="teal" loading={phase === "copying" || phase === "saving"} disabled={busy} onPress={() => void confirm()} />
          <NBButton label="Annuler" tone="card" disabled={phase === "saving"} onPress={back} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
