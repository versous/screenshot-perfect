import { Image } from "expo-image";
import { router } from "expo-router";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadges, ProgressBar } from "@/components/lectoria/Book";
import { BookRow } from "@/components/lectoria/BookRow";
import { NBButton } from "@/components/lectoria/Button";
import { SectionTitle } from "@/components/lectoria/Controls";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { agoLabel, type Book, durationLabel, percent } from "@/lib/catalog";
import { readable } from "@/lib/layout";
import { restoreSamples, STREAK_DAYS, useLibrary, WEEK_MINUTES } from "@/lib/library";
import { useSoon } from "@/lib/soon";
import { cn } from "@/lib/utils";

const DAYS = ["L", "M", "M", "J", "V", "S", "D"];

const mainProgress = (b: Book) => b.readProgress ?? b.audioProgress ?? 0;

function greeting(hour: number) {
  if (hour < 5) return "Bonne nuit";
  if (hour < 18) return "Bonjour";
  return "Bonsoir";
}

function ResumeCard({ book }: { book: Book }) {
  const open = () => router.push({ pathname: "/book/[id]", params: { id: book.id } });
  return (
    <Block tone="sun" depth={6} corner="hero" className="gap-inset p-inset">
      <View className="flex-row gap-inset">
        <BookCover book={book} width={104} />
        <View className="flex-1 gap-inline">
          <T variant="caption" className="font-sans-bold text-on-accent">
            Reprendre ma lecture
          </T>
          <T variant="title" className="text-on-accent" numberOfLines={3}>
            {book.title}
          </T>
          <T variant="body" className="text-on-accent" numberOfLines={1}>
            {book.author ?? "Auteur inconnu"}
          </T>
          <FormatBadges formats={book.formats} className="mt-inline" />
        </View>
      </View>
      <View className="gap-stack">
        {book.readProgress !== undefined ? (
          <View className="flex-row items-center gap-item">
            <Icon name="book.fill" size={20} tone="onAccent" />
            <ProgressBar value={book.readProgress} label="Progression de lecture" className="flex-1" />
            <T variant="strong" className="w-[48px] text-right text-on-accent">
              {percent(book.readProgress)}
            </T>
          </View>
        ) : null}
        {book.audioProgress !== undefined ? (
          <View className="flex-row items-center gap-item">
            <Icon name="headphones" size={20} tone="onAccent" />
            <ProgressBar value={book.audioProgress} tone="teal" label="Progression d'écoute" className="flex-1" />
            <T variant="strong" className="w-[48px] text-right text-on-accent">
              {percent(book.audioProgress)}
            </T>
          </View>
        ) : null}
      </View>
      <NBButton label="Reprendre" icon="play.fill" tone="ink" onPress={open} />
    </Block>
  );
}

function WeekCard() {
  const today = (new Date().getDay() + 6) % 7;
  const days = WEEK_MINUTES.slice(0, today + 1);
  const read = days.reduce((sum, d) => sum + d.read, 0);
  const listened = days.reduce((sum, d) => sum + d.listened, 0);
  const max = Math.max(...WEEK_MINUTES.map((d) => d.read + d.listened));
  return (
    <Block className="gap-inset p-inset">
      <View className="flex-row gap-inset">
        <View className="flex-1">
          <T variant="caption">Lu</T>
          <T variant="title">{durationLabel(read)}</T>
        </View>
        <View className="flex-1">
          <T variant="caption">Écouté</T>
          <T variant="title">{durationLabel(listened)}</T>
        </View>
      </View>
      <View className="flex-row items-end gap-stack" accessibilityLabel="Temps de lecture et d'écoute par jour cette semaine">
        {WEEK_MINUTES.map((d, i) => {
          const future = i > today;
          return (
            <View key={i} className="flex-1 items-center gap-inline">
              <View className="h-[72px] w-full justify-end">
                {future ? (
                  <View className="h-[6px] rounded-full bg-secondary" />
                ) : (
                  <View className="overflow-hidden rounded-[6px] border-2 border-ink">
                    <View className="bg-teal" style={{ height: Math.round((d.listened / max) * 64) }} />
                    <View className="bg-tangerine" style={{ height: Math.max(2, Math.round((d.read / max) * 64)) }} />
                  </View>
                )}
              </View>
              <T className={cn("text-[13px] leading-[18px]", i === today ? "font-sans-bold text-foreground" : "font-sans-medium text-muted-foreground")}>
                {DAYS[i]}
              </T>
            </View>
          );
        })}
      </View>
    </Block>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { books } = useLibrary();
  const soon = useSoon();
  const now = new Date();
  const today = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  const opened = books
    .filter((b) => b.lastOpenedMinutesAgo !== undefined)
    .sort((a, b) => (a.lastOpenedMinutesAgo ?? 0) - (b.lastOpenedMinutesAgo ?? 0));
  const current = opened.find((b) => mainProgress(b) < 1) ?? opened[0];
  const inProgress = books.filter((b) => b.id !== current?.id && mainProgress(b) > 0 && mainProgress(b) < 1);
  const recent = opened.filter((b) => b.id !== current?.id).slice(0, 4);
  const finished = books.filter((b) => mainProgress(b) >= 1).length;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingBottom: 32 }}
    >
      <View className="flex-row items-center gap-item px-margin">
        <View className="flex-1">
          <T variant="caption">{today.charAt(0).toUpperCase() + today.slice(1)}</T>
          <T variant="display" accessibilityRole="header">
            {greeting(now.getHours())}
          </T>
        </View>
        <Block
          tone="magenta"
          corner="pill"
          depth={3}
          onPress={() => router.navigate("/profile")}
          accessibilityLabel="Ouvrir mon profil"
          className="h-[48px] w-[48px] items-center justify-center"
        >
          <Icon name="person.fill" size={24} tone="onAccent" />
        </Block>
      </View>

      {books.length === 0 ? (
        <View className="items-center gap-item px-margin pt-pause">
          <View className="overflow-hidden rounded-hero border-2 border-ink">
            <Image source={require("../../assets/logo.png")} style={{ width: 120, height: 120 }} contentFit="cover" />
          </View>
          <T variant="title" className="mt-item text-center">
            Votre bibliothèque est vide
          </T>
          <T variant="body" className="text-center text-muted-foreground">
            Importez un livre ou un livre audio pour commencer à lire.
          </T>
          <NBButton label="Importer un livre" icon="plus" tone="tangerine" onPress={soon} outerClassName="mt-item self-stretch" />
          <NBButton label="Remettre les livres d'exemple" tone="card" onPress={restoreSamples} outerClassName="self-stretch" />
        </View>
      ) : (
        <>
          {current ? (
            <View className="px-margin pt-margin">
              <ResumeCard book={current} />
            </View>
          ) : null}

          <View className="px-margin pt-inset">
            <NBButton label="Importer un livre" icon="plus" tone="tangerine" onPress={soon} />
          </View>

          {inProgress.length > 0 ? (
            <View className="pt-group">
              <View className="px-margin">
                <SectionTitle
                  action={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Ouvrir la bibliothèque"
                      onPress={() => router.navigate("/library")}
                      className="min-h-[44px] flex-row items-center gap-inline active:opacity-60"
                    >
                      <T variant="strong">Bibliothèque</T>
                      <Icon name="chevron.right" size={18} />
                    </Pressable>
                  }
                >
                  En cours
                </SectionTitle>
              </View>
              <FlatList
                horizontal
                data={inProgress}
                keyExtractor={(b) => b.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, gap: 12 }}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}, ${percent(mainProgress(item))}`}
                    onPress={() => router.push({ pathname: "/book/[id]", params: { id: item.id } })}
                    className="w-[124px] gap-stack active:opacity-80"
                  >
                    <BookCover book={item} width={124} lift />
                    <View className="flex-row items-center gap-stack pr-inline">
                      <ProgressBar
                        value={mainProgress(item)}
                        tone={item.readProgress === undefined ? "teal" : "tangerine"}
                        className="flex-1"
                      />
                      <T variant="caption" className="font-sans-bold text-foreground">
                        {percent(mainProgress(item))}
                      </T>
                    </View>
                  </Pressable>
                )}
              />
            </View>
          ) : null}

          <View className="gap-item px-margin pt-group">
            <SectionTitle>Cette semaine</SectionTitle>
            <WeekCard />
            <View className="flex-row gap-item">
              <Block tone="teal" outerClassName="flex-1" className="p-inset">
                <T variant="display" className="text-on-accent">
                  {STREAK_DAYS}
                </T>
                <T variant="strong" className="text-on-accent">
                  jours d'affilée
                </T>
              </Block>
              <Block tone="magenta" outerClassName="flex-1" className="p-inset">
                <T variant="display" className="text-on-accent">
                  {finished}
                </T>
                <T variant="strong" className="text-on-accent">
                  {finished > 1 ? "livres terminés" : "livre terminé"}
                </T>
              </Block>
            </View>
          </View>

          {recent.length > 0 ? (
            <View className="px-margin pt-group">
              <SectionTitle>Consultés récemment</SectionTitle>
              <View className="pt-inline">
                {recent.map((b) => (
                  <BookRow key={b.id} book={b} detail={`${b.author ?? "Auteur inconnu"} · ${agoLabel(b.lastOpenedMinutesAgo ?? 0)}`} />
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
