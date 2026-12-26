import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadges, ProgressBar } from "@/components/lectoria/Book";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { CustomModal } from "@/components/lectoria/CustomModal";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { hasAudio, hasReading, isPaired, percent, sizeLabel } from "@/lib/catalog";
import { readable } from "@/lib/layout";
import { markOpened, updateBook, useBook } from "@/lib/library";

export default function BookScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = useBook(id);
  const [editOpen, setEditOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (id) markOpened(id);
  }, [id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const saveMetadata = async () => {
    if (!book) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setEditError("Le titre ne peut pas être vide.");
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await updateBook(book.id, {
        title: cleanTitle,
        author: author.trim() || null,
        category: category.trim() || null,
        description: description.trim() || null,
      });
      setEditOpen(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Impossible d’enregistrer les informations du livre.");
    } finally {
      setSaving(false);
    }
  };

  if (!book) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin">
        <T variant="title" className="text-center">
          Ce livre n'est plus dans la bibliothèque
        </T>
        <NBButton label="Retour" tone="card" onPress={back} />
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: insets.bottom + 32 }}
    >
      <View className="flex-row items-center justify-between">
        <IconButton icon="chevron.left" label="Retour" onPress={back} />
        <IconButton
          icon="pencil"
          label="Modifier les informations"
          onPress={() => {
            setTitle(book.title);
            setAuthor(book.author ?? "");
            setCategory(book.category ?? "");
            setDescription(book.description ?? "");
            setEditError(null);
            setEditOpen(true);
          }}
        />
      </View>

      <View className="items-center pt-inset">
        <BookCover book={book} width={188} lift />
      </View>

      <View className="items-center gap-inline pt-margin">
        <T className="text-center font-display text-[28px] leading-[33px] text-foreground" accessibilityRole="header">
          {book.title}
        </T>
        <T variant="heading" className="text-center text-muted-foreground">
          {book.author ?? "Auteur inconnu"}
        </T>
        <T variant="caption" className="text-center">
          {[book.category ?? "Sans catégorie", ...book.collections].join(" · ")}
        </T>
        <FormatBadges formats={book.formats} className="justify-center pt-stack" />
        {book.files[0] ? (
          <T variant="caption" className="text-center">
            {`Importé le ${new Date(book.files[0].importedAt).toLocaleDateString("fr-FR")} · ${sizeLabel(book.files.reduce((sum, file) => sum + file.size, 0))}`}
          </T>
        ) : null}
        {book.files.some((file) => file.availability === "missing") ? (
          <T variant="caption" className="text-center text-destructive">
            Un fichier associé n’est plus disponible sur cet appareil.
          </T>
        ) : null}
      </View>

      <View className="flex-row gap-item pt-margin">
        {hasReading(book) ? (
          <NBButton
            label="Lire"
            icon="book.fill"
            tone="sun"
            onPress={() => router.push({ pathname: "/reader/[id]", params: { id: book.id } })}
            outerClassName="flex-1"
          />
        ) : null}
        {hasAudio(book) ? (
          <NBButton
            label="Écouter"
            icon="headphones"
            tone="teal"
            onPress={() => router.push({ pathname: "/audio/[id]", params: { id: book.id } })}
            outerClassName="flex-1"
          />
        ) : null}
      </View>
      {hasAudio(book) && !book.sample ? (
        <NBButton
          label={`Gérer les chapitres audio (${book.files.filter((file) => ["MP3", "M4A", "M4B", "WAV", "AAC"].includes(file.format)).length})`}
          icon="list.bullet"
          tone="card"
          onPress={() => router.push({ pathname: "/audio-import", params: { bookId: book.id } })}
          outerClassName="mt-item"
        />
      ) : null}

      <View className="gap-item pt-group">
        {book.readProgress !== undefined ? (
          <Block className="gap-stack p-inset">
            <View className="flex-row items-center gap-stack">
              <Icon name="book.fill" size={20} />
              <T variant="heading" className="flex-1">
                Lecture
              </T>
              <T variant="heading">{percent(book.readProgress)}</T>
            </View>
            <ProgressBar value={book.readProgress} tone="tangerine" label="Progression de lecture" />
            {book.readPosition ? <T variant="caption">{book.readPosition}</T> : null}
          </Block>
        ) : null}
        {book.audioProgress !== undefined ? (
          <Block className="gap-stack p-inset">
            <View className="flex-row items-center gap-stack">
              <Icon name="headphones" size={20} />
              <T variant="heading" className="flex-1">
                Écoute
              </T>
              <T variant="heading">{percent(book.audioProgress)}</T>
            </View>
            <ProgressBar value={book.audioProgress} tone="teal" label="Progression d'écoute" />
            {book.audioPosition ? <T variant="caption">{book.audioPosition}</T> : null}
          </Block>
        ) : null}
        {isPaired(book) ? (
          <View className="flex-row items-start gap-stack pt-inline">
            <Icon name="link" size={18} tone="muted" />
            <T variant="caption" className="flex-1">
              Version à lire et version audio associées à la main. Chaque progression est suivie séparément.
            </T>
          </View>
        ) : null}
      </View>

      <View className="gap-stack pt-group">
        <T variant="title" accessibilityRole="header">
          Résumé
        </T>
        <T variant="body" className={book.description ? undefined : "text-muted-foreground"}>
          {book.description ?? "Aucune description trouvée dans le fichier. Vous pourrez en ajouter une."}
        </T>
      </View>

      <CustomModal visible={editOpen} title="Modifier les informations" onClose={() => setEditOpen(false)} className="max-h-[88%]">
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-stack">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Titre"
            accessibilityLabel="Titre"
            returnKeyType="next"
            className="min-h-[50px] rounded-control border-2 border-ink bg-card px-item font-sans text-[16px] text-foreground"
          />
          <TextInput
            value={author}
            onChangeText={setAuthor}
            placeholder="Auteur"
            accessibilityLabel="Auteur"
            returnKeyType="next"
            className="min-h-[50px] rounded-control border-2 border-ink bg-card px-item font-sans text-[16px] text-foreground"
          />
          <TextInput
            value={category}
            onChangeText={setCategory}
            placeholder="Catégorie"
            accessibilityLabel="Catégorie"
            returnKeyType="next"
            className="min-h-[50px] rounded-control border-2 border-ink bg-card px-item font-sans text-[16px] text-foreground"
          />
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Description"
            accessibilityLabel="Description"
            multiline
            textAlignVertical="top"
            className="min-h-[100px] rounded-control border-2 border-ink bg-card px-item py-stack font-sans text-[16px] text-foreground"
          />
          {editError ? <T variant="caption" className="text-destructive">{editError}</T> : null}
          <NBButton label="Enregistrer" tone="sun" onPress={() => void saveMetadata()} loading={saving} disabled={saving} />
          <NBButton label="Annuler" tone="card" onPress={() => setEditOpen(false)} disabled={saving} />
        </ScrollView>
      </CustomModal>
    </ScrollView>
  );
}
