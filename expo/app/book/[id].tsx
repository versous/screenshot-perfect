import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadges, ProgressBar } from "@/components/lectoria/Book";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { hasAudio, hasReading, isPaired, percent } from "@/lib/catalog";
import { readable } from "@/lib/layout";
import { markOpened, useBook } from "@/lib/library";
import { useSoon } from "@/lib/soon";

export default function BookScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = useBook(id);
  useEffect(() => {
    if (id) markOpened(id);
  }, [id]);
  const soon = useSoon();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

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
      <View className="flex-row">
        <IconButton icon="chevron.left" label="Retour" onPress={back} />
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
      </View>

      <View className="flex-row gap-item pt-margin">
        {hasReading(book) ? <NBButton label="Lire" icon="book.fill" tone="sun" onPress={soon} outerClassName="flex-1" /> : null}
        {hasAudio(book) ? <NBButton label="Écouter" icon="headphones" tone="teal" onPress={soon} outerClassName="flex-1" /> : null}
      </View>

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
    </ScrollView>
  );
}
