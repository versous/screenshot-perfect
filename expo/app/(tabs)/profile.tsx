import type { ReactNode } from "react";
import { router } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SFSymbol } from "sf-symbols-typescript";

import { Block } from "@/components/lectoria/Block";
import { PremiumTag } from "@/components/lectoria/Book";
import { NBButton } from "@/components/lectoria/Button";
import { SectionTitle } from "@/components/lectoria/Controls";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { useToast } from "@/components/ui/Toast";
import { readable } from "@/lib/layout";
import { clearSamples, type ReaderTheme, restoreSamples, setReaderTheme, useLibrary } from "@/lib/library";
import { readerThemes } from "@/lib/theme";
import { cn } from "@/lib/utils";

type RowProps = { icon: SFSymbol; label: string; value?: string; trailing?: ReactNode; onPress?: () => void; first?: boolean };

function Row({ icon, label, value, trailing, onPress, first }: RowProps) {
  const content = (
    <>
      <Icon name={icon} size={22} />
      <View className="flex-1">
        <T variant="strong">{label}</T>
        {value ? <T variant="caption">{value}</T> : null}
      </View>
      {trailing}
      {onPress ? <Icon name="chevron.right" size={18} tone="muted" /> : null}
    </>
  );
  const cls = cn("min-h-[56px] flex-row items-center gap-item px-inset py-stack", !first && "border-t-2 border-ink");
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} className={cn(cls, "active:bg-secondary")}>
      {content}
    </Pressable>
  ) : (
    <View className={cls}>{content}</View>
  );
}

const PREMIUM = ["Synchronisation cloud", "Sauvegarde des fichiers originaux", "Statistiques avancées", "Thèmes personnalisés"];
const THEMES: ReaderTheme[] = ["clair", "sepia", "sombre"];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { books, readerTheme } = useLibrary();
  const toast = useToast();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32 }}
    >
      <T variant="display" accessibilityRole="header">
        Profil
      </T>

      <View className="flex-row items-center gap-inset pt-inset">
        <View className="h-[72px] w-[72px] items-center justify-center rounded-full border-2 border-ink bg-magenta">
          <Icon name="person.fill" size={36} tone="onAccent" />
        </View>
        <View className="flex-1">
          <T variant="title">Lecteur invité</T>
          <T variant="caption">Sans compte · bibliothèque sur ce téléphone</T>
        </View>
      </View>

      <Block tone="sun" depth={6} corner="hero" outerClassName="mt-group" className="gap-item p-inset">
        <View className="flex-row items-center gap-stack">
          <Icon name="sparkles" size={24} tone="onAccent" />
          <T variant="title" className="flex-1 text-on-accent">
            Lectoria Premium
          </T>
        </View>
        <View className="gap-inline">
          {PREMIUM.map((line) => (
            <View key={line} className="flex-row items-center gap-stack">
              <Icon name="checkmark" size={18} tone="onAccent" />
              <T variant="body" className="flex-1 text-on-accent">
                {line}
              </T>
            </View>
          ))}
        </View>
        <NBButton label="Découvrir Premium" tone="ink" onPress={() => router.push("/premium")} />
      </Block>

      <View className="gap-item pt-group">
        <SectionTitle>Préférences de lecture</SectionTitle>
        <View className="flex-row gap-item">
          {THEMES.map((key) => {
            const theme = readerThemes[key];
            const selected = readerTheme === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Thème de lecture ${theme.label}`}
                accessibilityState={{ selected }}
                onPress={() => setReaderTheme(key)}
                className="flex-1 items-center gap-stack active:opacity-80"
              >
                <View
                  className={cn("h-[72px] w-full items-center justify-center rounded-control border-2 border-ink", selected && "border-4")}
                  style={{ backgroundColor: theme.paper }}
                >
                  <T className="font-display text-[26px] leading-[32px]" style={{ color: theme.ink }}>
                    Aa
                  </T>
                </View>
                <View className={cn("rounded-full px-item py-[2px]", selected && "bg-foreground")}>
                  <T variant="strong" className={selected ? "text-background" : "text-foreground"}>
                    {theme.label}
                  </T>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="gap-item pt-group">
        <SectionTitle>Application</SectionTitle>
        <Block className="overflow-hidden">
          <Row first icon="globe" label="Langue" value="Français" />
          <Row icon="moon" label="Thème" value="Suit le réglage du téléphone" onPress={() => router.push("/settings")} />
          <Row icon="arrow.triangle.2.circlepath" label="Synchronisation" value="Désactivée" trailing={<PremiumTag />} onPress={() => router.push("/account")} />
        </Block>
      </View>

      <View className="gap-item pt-group">
        <SectionTitle>Ma bibliothèque</SectionTitle>
        <Block className="overflow-hidden">
          <Row
            first
            icon="books.vertical"
            label={`${books.length} ${books.length > 1 ? "livres" : "livre"}`}
            value="Fichiers stockés sur ce téléphone"
          />
          {books.length > 0 ? (
            <Row
              icon="trash"
              label="Retirer les livres d'exemple"
              value="Pour voir Lectoria avec une bibliothèque vide"
              onPress={() => {
                clearSamples();
                toast.show({ message: "Livres d'exemple retirés", action: { label: "Annuler", onPress: restoreSamples } });
              }}
            />
          ) : (
            <Row icon="arrow.counterclockwise" label="Remettre les livres d'exemple" onPress={restoreSamples} />
          )}
        </Block>
      </View>

      <View className="gap-item pt-group">
        <SectionTitle>Confidentialité et aide</SectionTitle>
        <Block className="overflow-hidden">
          <Row first icon="lock" label="Confidentialité" value="Sans compte, rien ne quitte ce téléphone" onPress={() => router.push("/settings")} />
          <Row icon="person.crop.circle" label="Compte invité" value="Créer un compte" onPress={() => router.push("/account")} />
        </Block>
      </View>
    </ScrollView>
  );
}
