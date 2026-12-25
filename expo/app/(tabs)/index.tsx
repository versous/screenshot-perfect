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
import { type Book, isCurrent, isFinished, mainProgress, percent, weekOf } from "@/lib/catalog";
import { useI18n } from "@/lib/i18n";
import { readable } from "@/lib/layout";
import { clearSamples, restoreSamples, useLibrary } from "@/lib/library";
import { cn } from "@/lib/utils";

function ResumeCard({ book }: { book: Book }) {
  const { t } = useI18n();
  const open = () => router.push({ pathname: "/book/[id]", params: { id: book.id } });
  return (
    <Block tone="sun" depth={6} corner="hero" className="gap-inset p-inset">
      <View className="flex-row gap-inset">
        <BookCover book={book} width={104} />
        <View className="flex-1 gap-inline">
          <T variant="caption" className="font-sans-bold text-on-accent">
            {t("home.resume")}
          </T>
          <T variant="title" className="text-on-accent" numberOfLines={3}>
            {book.title}
          </T>
          <T variant="body" className="text-on-accent" numberOfLines={1}>
            {book.author ?? t("common.unknownAuthor")}
          </T>
          <FormatBadges formats={book.formats} className="mt-inline" />
        </View>
      </View>
      <View className="gap-stack">
        {book.readProgress !== undefined ? (
          <View className="flex-row items-center gap-item">
            <Icon name="book.fill" size={20} tone="onAccent" />
            <ProgressBar value={book.readProgress} label={t("progress.read")} className="flex-1" />
            <T variant="strong" className="w-[48px] text-right text-on-accent">
              {percent(book.readProgress)}
            </T>
          </View>
        ) : null}
        {book.audioProgress !== undefined ? (
          <View className="flex-row items-center gap-item">
            <Icon name="headphones" size={20} tone="onAccent" />
            <ProgressBar value={book.audioProgress} tone="teal" label={t("progress.audio")} className="flex-1" />
            <T variant="strong" className="w-[48px] text-right text-on-accent">
              {percent(book.audioProgress)}
            </T>
          </View>
        ) : null}
      </View>
      <NBButton label={t("home.resumeAction")} icon="play.fill" tone="ink" onPress={open} />
    </Block>
  );
}

function WeekCard() {
  const { t, duration } = useI18n();
  const { activity } = useLibrary();
  const now = new Date();
  const today = (now.getDay() + 6) % 7;
  // Only minutes the readers really logged; nothing is shown as read or listened before a first session.
  const week = weekOf(activity, now);
  const read = week.reduce((sum, d) => sum + d.read, 0);
  const listened = week.reduce((sum, d) => sum + d.listened, 0);
  const max = Math.max(1, ...week.map((d) => d.read + d.listened));
  const days = t("home.days");
  return (
    <Block className="gap-inset p-inset">
      <View className="flex-row gap-inset">
        <View className="flex-1">
          <T variant="caption">{t("home.read")}</T>
          <T variant="title">{duration(read)}</T>
        </View>
        <View className="flex-1">
          <T variant="caption">{t("home.listened")}</T>
          <T variant="title">{duration(listened)}</T>
        </View>
      </View>
      {read + listened === 0 ? (
        <T variant="body" className="text-muted-foreground">
          {t("home.weekEmpty")}
        </T>
      ) : (
        <View className="flex-row items-end gap-stack" accessibilityLabel={t("home.weekChart")}>
          {week.map((d, i) => (
            <View key={d.day} className="flex-1 items-center gap-inline">
              <View className="h-[72px] w-full justify-end">
                {d.read + d.listened === 0 ? (
                  <View className="h-[6px] rounded-full bg-secondary" />
                ) : (
                  <View className="overflow-hidden rounded-[6px] border-2 border-ink">
                    <View className="bg-teal" style={{ height: Math.round((d.listened / max) * 64) }} />
                    <View className="bg-tangerine" style={{ height: Math.round((d.read / max) * 64) }} />
                  </View>
                )}
              </View>
              <T className={cn("text-[13px] leading-[18px]", i === today ? "font-sans-bold text-foreground" : "font-sans-medium text-muted-foreground")}>
                {days[i]}
              </T>
            </View>
          ))}
        </View>
      )}
    </Block>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { books, ready } = useLibrary();
  const { t, tn, ago, locale } = useI18n();
  const now = new Date();
  const hour = now.getHours();
  const today = now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const greeting = t(hour < 5 ? "home.night" : hour < 18 ? "home.morning" : "home.evening");

  const opened = books.filter((b) => b.lastOpenedAt !== undefined).sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
  const current = opened.find((b) => !isFinished(b)) ?? opened[0];
  const inProgress = books.filter((b) => b.id !== current?.id && isCurrent(b));
  // Example books are never counted or shown in the recent-imported section.
  const own = books.filter((b) => !b.sample);
  const recent = [...own]
    .filter((b) => b.id !== current?.id)
    .sort((a, b) => b.addedAt - a.addedAt)
    .slice(0, 4);
  const finished = own.filter(isFinished).length;
  const hasSamples = books.some((b) => b.sample);

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingBottom: 32 }}
    >
      <View className="flex-row items-center gap-item px-margin">
        <View className="flex-1">
          <T variant="caption">{today.charAt(0).toUpperCase() + today.slice(1)}</T>
          <T variant="display" accessibilityRole="header">
            {greeting}
          </T>
        </View>
        <Block
          tone="magenta"
          corner="pill"
          depth={3}
          onPress={() => router.navigate("/profile")}
          accessibilityLabel={t("home.openProfile")}
          className="h-[48px] w-[48px] items-center justify-center"
        >
          <Icon name="person.fill" size={24} tone="onAccent" />
        </Block>
      </View>

      {!ready ? null : books.length === 0 ? (
        <View className="items-center gap-item px-margin pt-pause">
          <View className="overflow-hidden rounded-hero border-2 border-ink">
            <Image source={require("../../assets/logo.png")} style={{ width: 120, height: 120 }} contentFit="cover" />
          </View>
          <T variant="title" className="mt-item text-center">
            {t("home.emptyTitle")}
          </T>
          <T variant="body" className="text-center text-muted-foreground">
            {t("home.emptyBody")}
          </T>
          <NBButton label={t("home.importFirst")} icon="plus" tone="tangerine" onPress={() => router.push("/import")} outerClassName="mt-item self-stretch" />
          <NBButton label={t("home.trySamples")} tone="card" onPress={restoreSamples} outerClassName="self-stretch" />
        </View>
      ) : (
        <>
          {hasSamples ? (
            <View className="flex-row items-center gap-item px-margin pt-item">
              <T variant="caption" className="flex-1">
                {t("home.samples")}
              </T>
              <Pressable
                accessibilityRole="button"
                onPress={clearSamples}
                className="min-h-[44px] justify-center active:opacity-60"
              >
                <T variant="strong">{t("home.removeSamples")}</T>
              </Pressable>
            </View>
          ) : null}
          {current ? (
            <View className="px-margin pt-margin">
              <ResumeCard book={current} />
            </View>
          ) : null}

          <View className="px-margin pt-inset">
            <NBButton label={t("home.import")} icon="plus" tone="tangerine" onPress={() => router.push("/import")} />
          </View>

          {inProgress.length > 0 ? (
            <View className="pt-group">
              <View className="px-margin">
                <SectionTitle
                  action={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("home.openLibrary")}
                      onPress={() => router.navigate("/library")}
                      className="min-h-[44px] flex-row items-center gap-inline active:opacity-60"
                    >
                      <T variant="strong">{t("home.library")}</T>
                      <Icon name="chevron.right" size={18} />
                    </Pressable>
                  }
                >
                  {t("home.current")}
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
            <SectionTitle>{t("home.week")}</SectionTitle>
            <WeekCard />
            <View className="flex-row gap-item">
              <Block tone="teal" outerClassName="flex-1" className="p-inset">
                <T variant="display" className="text-on-accent">
                  {own.length}
                </T>
                <T variant="strong" className="text-on-accent">
                  {tn("home.owned", own.length)}
                </T>
              </Block>
              <Block tone="magenta" outerClassName="flex-1" className="p-inset">
                <T variant="display" className="text-on-accent">
                  {finished}
                </T>
                <T variant="strong" className="text-on-accent">
                  {tn("home.finished", finished)}
                </T>
              </Block>
            </View>
          </View>

          {recent.length > 0 ? (
            <View className="px-margin pt-group">
              <SectionTitle>{t("home.recent")}</SectionTitle>
              <View className="pt-inline">
                {recent.map((b) => (
                  <BookRow key={b.id} book={b} detail={`${b.author ?? t("common.unknownAuthor")} · ${ago(b.lastOpenedAt ?? now.getTime())}`} />
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
