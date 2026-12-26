import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadge, ProgressBar } from "@/components/lectoria/Book";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { type Format, sizeLabel, type Tone } from "@/lib/catalog";
import { addBook, newId, useLibrary } from "@/lib/library";
import {
  canPick,
  discardCover,
  discardPicked,
  forget,
  keep,
  pickFile,
  readBytes,
  readPrefix,
  stageCover,
  type Picked,
  type StagedCover,
} from "@/lib/import/device";
import { inspectMetadata, validateFileHeader, type Inspection } from "@/lib/import/inspect";
import { checkFile, findDuplicate, MAX_ANALYSIS_SIZE } from "@/lib/import/rules";
import { readable } from "@/lib/layout";

type Draft = Inspection & { coverFile: StagedCover | null };
type Phase = "idle" | "picking" | "analyzing" | "copying" | "saving";
const MAX_COVER_SIZE = 5 * 1024 * 1024;
const tones: readonly Tone[] = ["sun", "tangerine", "teal", "magenta"];

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Une erreur inattendue a interrompu l’import.";
}

export default function ImportScreen() {
  const insets = useSafeAreaInsets();
  const { data } = useLibrary();
  const toast = useToast();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [format, setFormat] = useState<Format | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ copied: 0, total: 0 });
  const controller = useRef<AbortController | null>(null);
  const active = useRef(true);
  const coverRef = useRef<StagedCover | null>(null);
  const pickedRef = useRef<Picked | null>(null);

  useEffect(
    () => () => {
      active.current = false;
      controller.current?.abort();
      discardCover(coverRef.current);
      discardPicked(pickedRef.current);
    },
    [],
  );

  const backToLibrary = () => {
    controller.current?.abort();
    discardPicked(pickedRef.current);
    pickedRef.current = null;
    router.replace("/library");
  };

  const chooseBook = async () => {
    if (!canPick) {
      setError("Le sélecteur de fichiers natif n’est pas disponible dans cette version de l’application.");
      return;
    }
    const operation = new AbortController();
    controller.current = operation;
    setPhase("picking");
    setError(null);
    let staged: Picked | null = null;
    try {
      staged = await pickFile();
      if (!active.current || operation.signal.aborted) {
        discardPicked(staged);
        return;
      }
      if (!staged) {
        setPhase("idle");
        return;
      }
      pickedRef.current = staged;
      const selected = staged;
      const checked = checkFile(selected.name, selected.size, selected.mime);
      if ("problem" in checked) {
        const messages = {
          unsupported: "Format non pris en charge. Choisissez un EPUB, PDF, CBZ ou fichier audio.",
          tooLarge: "Le fichier dépasse la limite de 2 Go.",
          empty: "Le fichier est vide.",
        };
        throw new Error(messages[checked.problem]);
      }
      const duplicate = findDuplicate(data.files, selected.name, selected.size);
      if (duplicate) throw new Error("Ce fichier est déjà présent dans votre bibliothèque.");

      setPicked(selected);
      setFormat(checked.format);
      setPhase("analyzing");
      const prefix = await readPrefix(selected, checked.format === "PDF" ? 1024 : 16);
      validateFileHeader(checked.format, prefix);

      let metadataBytes: Uint8Array | undefined;
      if (
        (checked.format === "EPUB" || checked.format === "CBZ") &&
        selected.size !== undefined &&
        selected.size <= MAX_ANALYSIS_SIZE
      ) {
        metadataBytes = await readBytes(selected);
      }
      const inspection = inspectMetadata(selected.name, checked.format, metadataBytes);
      let coverFile: StagedCover | null = null;
      if (inspection.cover) {
        if (
          inspection.cover.bytes.byteLength > MAX_COVER_SIZE ||
          (Platform.OS === "web" && inspection.cover.bytes.byteLength > 250 * 1024)
        ) {
          toast.show({ message: "La couverture intégrée est trop volumineuse; vous pourrez en choisir une autre." });
        } else {
          coverFile = await stageCover(inspection.cover.bytes, inspection.cover.mime);
        }
      }
      if (!active.current || operation.signal.aborted) {
        discardCover(coverFile);
        return;
      }
      coverRef.current = coverFile;
      setDraft({ ...inspection, coverFile });
      setPhase("idle");
    } catch (caught) {
      if (staged) {
        try {
          discardPicked(staged);
        } catch (cleanupError) {
          caught = new AggregateError(
            [caught, cleanupError],
            "L’analyse a échoué et le fichier temporaire n’a pas pu être supprimé.",
          );
        }
        if (pickedRef.current === staged) pickedRef.current = null;
      }
      if (!active.current) return;
      if (operation.signal.aborted) {
        setPhase("idle");
        return;
      }
      setError(messageOf(caught));
      setPhase("idle");
    }
  };

  const chooseCover = async () => {
    const operation = new AbortController();
    controller.current = operation;
    setError(null);
    setPhase("picking");
    let staged: Picked | null = null;
    try {
      staged = await pickFile(true);
      if (!active.current || operation.signal.aborted) {
        discardPicked(staged);
        return;
      }
      if (!staged) {
        setPhase("idle");
        return;
      }
      const selected = staged;
      const extension = selected.name.split(".").pop()?.toLowerCase();
      const imageMime =
        selected.mime ??
        (extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : extension === "gif" ? "image/gif" : "image/jpeg");
      if (!imageMime.startsWith("image/")) throw new Error("Choisissez un fichier image.");
      if (Platform.OS === "web" && (selected.size ?? 0) > 250 * 1024) {
        throw new Error("Sur le Web, la couverture doit faire au maximum 250 Ko pour être conservée localement.");
      }
      if (selected.size !== undefined && selected.size > MAX_COVER_SIZE) {
        throw new Error("La couverture doit faire au maximum 5 Mo.");
      }
      const bytes = await readBytes(selected);
      discardPicked(selected);
      staged = null;
      if (bytes.byteLength > MAX_COVER_SIZE) throw new Error("La couverture doit faire au maximum 5 Mo.");
      if (Platform.OS === "web" && bytes.byteLength > 250 * 1024) {
        throw new Error("Sur le Web, la couverture doit faire au maximum 250 Ko pour être conservée localement.");
      }
      const next = await stageCover(bytes, imageMime);
      if (!active.current || operation.signal.aborted) {
        discardCover(next);
        return;
      }
      discardCover(coverRef.current);
      coverRef.current = next;
      setDraft((current) => (current ? { ...current, coverFile: next } : current));
      setPhase("idle");
    } catch (caught) {
      if (staged) {
        try {
          discardPicked(staged);
        } catch (cleanupError) {
          caught = new AggregateError(
            [caught, cleanupError],
            "La sélection de couverture a échoué et le fichier temporaire n’a pas pu être supprimé.",
          );
        }
      }
      if (!active.current) return;
      if (!operation.signal.aborted) setError(messageOf(caught));
      setPhase("idle");
    }
  };

  const confirmImport = async () => {
    if (!picked || !format || !draft) return;
    const operation = new AbortController();
    controller.current = operation;
    setError(null);
    setPhase("copying");
    setProgress({ copied: 0, total: picked.size ?? 0 });
    const id = newId();
    try {
      const extension = picked.name.includes(".")
        ? picked.name.split(".").pop()?.toLowerCase() ?? format.toLowerCase()
        : format.toLowerCase();
      const kept = await keep(picked, id, extension, draft.coverFile, {
        signal: operation.signal,
        onProgress: setProgress,
      });
      if (!active.current || operation.signal.aborted) {
        await forget([kept.uri, kept.cover]);
        return;
      }
      setPhase("saving");
      await addBook({
        id,
        title: draft.title.trim() || picked.name,
        author: draft.author?.trim() || null,
        category: draft.category?.trim() || null,
        description: draft.description?.trim() || null,
        cover: kept.cover,
        file: {
          format,
          name: picked.name,
          size: kept.size,
          importedAt: Date.now(),
          availability: "available",
          uri: kept.uri,
        },
      });
      if (!active.current) return;
      try {
        discardPicked(pickedRef.current);
      } catch (cleanupError) {
        toast.show({
          message: `Le livre a été ajouté, mais le fichier temporaire n’a pas pu être supprimé : ${messageOf(cleanupError)}`,
        });
      } finally {
        pickedRef.current = null;
      }
      if (kept.coverDropped) toast.show({ message: "Le livre a été ajouté sans sa couverture, trop volumineuse pour le Web." });
      discardCover(draft.coverFile);
      coverRef.current = null;
      router.replace("/library");
    } catch (caught) {
      if (!active.current) return;
      if (operation.signal.aborted) {
        setPhase("idle");
        return;
      }
      setError(messageOf(caught));
      setPhase("idle");
    }
  };

  const updateDraft = (key: "title" | "author" | "category" | "description", value: string) => {
    setDraft((current) => {
      if (!current) return current;
      if (key === "title") return { ...current, title: value };
      if (key === "author") return { ...current, author: value || null };
      if (key === "category") return { ...current, category: value || null };
      return { ...current, description: value || null };
    });
  };
  const busy = phase !== "idle";

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center gap-item">
          <IconButton icon="chevron.left" label="Retour à la bibliothèque" onPress={backToLibrary} />
          <T variant="display" accessibilityRole="header" className="flex-1">
            Importer un livre
          </T>
        </View>

        {!draft ? (
          <View className="gap-item pt-group">
            <T variant="body" className="text-muted-foreground">
              EPUB, PDF, CBZ et livres audio MP3, M4A, M4B, WAV ou AAC. Les fichiers restent sur cet appareil.
            </T>
            <Block className="gap-item p-inset">
              <View className="flex-row items-center gap-item">
                <Icon name="doc.badge.plus" size={24} />
                <View className="flex-1">
                  <T variant="heading">Choisir un fichier</T>
                  <T variant="caption">Jusqu’à 2 Go · fichier copié dans le stockage de l’application</T>
                </View>
              </View>
              <NBButton label="Parcourir les fichiers" icon="folder" tone="tangerine" loading={phase === "picking" || phase === "analyzing"} onPress={() => void chooseBook()} />
            </Block>
            <Block className="gap-item p-inset">
              <View className="flex-row items-center gap-item">
                <Icon name="headphones" size={24} />
                <View className="flex-1">
                  <T variant="heading">Livre audio multi-chapitres</T>
                  <T variant="caption">Regrouper plusieurs pistes dans un seul livre</T>
                </View>
              </View>
              <NBButton
                label="Créer un livre audio"
                icon="headphones"
                tone="teal"
                onPress={() => router.push("/audio-import")}
              />
            </Block>
          </View>
        ) : (
          <View className="gap-item pt-group">
            <T variant="title" accessibilityRole="header">
              Vérifier les informations
            </T>
            <View className="flex-row items-center gap-item">
              {draft.coverFile ? (
                <Image source={{ uri: draft.coverFile.preview }} contentFit="cover" className="h-[150px] w-[100px] rounded-control border-2 border-ink" />
              ) : (
                <BookCover
                  book={{ title: draft.title, author: draft.author, cover: null, tone: tones[0], formats: [format!] }}
                  width={100}
                />
              )}
              <View className="flex-1 gap-stack">
                <FormatBadge format={format!} />
                <T variant="caption" numberOfLines={2}>{picked?.name}</T>
                <T variant="caption">{sizeLabel(picked?.size ?? 0)}</T>
                <NBButton label="Changer la couverture" icon="photo" tone="card" disabled={busy} onPress={() => void chooseCover()} loading={phase === "picking"} />
              </View>
            </View>
            <View className="gap-stack">
              <T variant="strong">Titre</T>
              <Input value={draft.title} onChangeText={(value) => updateDraft("title", value)} accessibilityLabel="Titre du livre" editable={!busy} />
              <T variant="strong">Auteur</T>
              <Input value={draft.author ?? ""} onChangeText={(value) => updateDraft("author", value)} accessibilityLabel="Auteur" editable={!busy} />
              <T variant="strong">Catégorie</T>
              <Input value={draft.category ?? ""} onChangeText={(value) => updateDraft("category", value)} accessibilityLabel="Catégorie" editable={!busy} />
              <T variant="strong">Résumé</T>
              <Input
                value={draft.description ?? ""}
                onChangeText={(value) => updateDraft("description", value)}
                accessibilityLabel="Résumé"
                multiline
                className="min-h-[96px]"
                textAlignVertical="top"
                editable={!busy}
              />
            </View>
          </View>
        )}

        {error ? (
          <View className="mt-item rounded-control border-2 border-destructive bg-card p-inset">
            <T variant="body" className="text-destructive">{error}</T>
          </View>
        ) : null}

        {phase === "copying" ? (
          <View className="gap-stack pt-item">
            <T variant="strong">Copie sécurisée du fichier…</T>
            {progress.total > 0 ? (
              <ProgressBar value={progress.copied / progress.total} label="Progression de l’importation" tone="tangerine" />
            ) : null}
            <T variant="caption">{progress.total > 0 ? `${Math.round((progress.copied / progress.total) * 100)} %` : "Préparation…"}</T>
          </View>
        ) : null}
        {phase === "saving" ? (
          <View className="items-center gap-stack pt-item">
            <T variant="strong">Enregistrement dans la bibliothèque…</T>
            <ProgressBar value={1} label="Fichier copié, enregistrement des métadonnées" tone="tangerine" />
          </View>
        ) : null}

        {draft ? (
          <View className="gap-item pt-margin">
            <NBButton label="Confirmer l’importation" icon="checkmark" tone="tangerine" loading={phase === "copying" || phase === "saving"} onPress={() => void confirmImport()} />
            <NBButton label="Annuler" tone="card" disabled={phase === "saving"} onPress={backToLibrary} />
          </View>
        ) : null}
        {!draft && phase === "analyzing" ? (
          <View className="items-center gap-stack pt-item">
            <ProgressBar value={0.45} label="Analyse des métadonnées" tone="tangerine" />
            <T variant="caption">Vérification du fichier et lecture des métadonnées…</T>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
