import { Image } from "expo-image";
import { View } from "react-native";

import { coverSource } from "@/lib/covers";
import { useI18n } from "@/lib/i18n";
import { type Book, type Format, hasReading, isAudio, type Tone } from "@/lib/catalog";
import { cn } from "@/lib/utils";

import { Icon } from "./Icon";
import { T } from "./T";

const toneBg: Record<Tone, string> = { sun: "bg-sun", tangerine: "bg-tangerine", teal: "bg-teal", magenta: "bg-magenta" };

const formatBg = (f: Format) => (isAudio(f) ? "bg-teal" : f === "EPUB" ? "bg-sun" : f === "PDF" ? "bg-tangerine" : "bg-magenta");

/** Format badge: warm colours are files to read, turquoise is always audio. */
export function FormatBadge({ format }: { format: Format }) {
  return (
    <View className={cn("rounded-[7px] border-2 border-ink px-[6px] py-[1px]", formatBg(format))}>
      <T className="font-sans-bold text-[12px] leading-[16px] text-on-accent">{format}</T>
    </View>
  );
}

export function FormatBadges({ formats, className }: { formats: Format[]; className?: string }) {
  return (
    <View className={cn("flex-row flex-wrap gap-inline", className)}>
      {formats.map((f) => (
        <FormatBadge key={f} format={f} />
      ))}
    </View>
  );
}

/** Small label for what needs a subscription. */
export function PremiumTag() {
  return (
    <View className="rounded-full border-2 border-ink bg-magenta px-stack py-[1px]">
      <T className="font-sans-bold text-[12px] leading-[16px] text-on-accent">Premium</T>
    </View>
  );
}

type CoverProps = { book: Pick<Book, "title" | "author" | "cover" | "tone" | "formats">; width: number; className?: string; /** Draws the hard offset shadow; the box is then 4 pt wider and taller. */ lift?: boolean };

/**
 * A book's cover at 2:3. When the file had no cover, the title is set on a block of the book's colour, so a book
 * with missing metadata still looks like a book.
 */
export function BookCover({ book, width, className, lift }: CoverProps) {
  const { t } = useI18n();
  if (lift) {
    const inner = width - 4;
    return (
      <View style={{ width, height: Math.round(inner * 1.5) + 4 }}>
        <View pointerEvents="none" className="absolute rounded-control bg-ink" style={{ top: 4, left: 4, right: 0, bottom: 0 }} />
        <BookCover book={book} width={inner} className={className} />
      </View>
    );
  }
  const height = Math.round(width * 1.5);
  const small = width < 90;
  const source = coverSource(book.cover);
  return (
    <View
      accessibilityLabel={t("common.coverOf", { title: book.title })}
      className={cn("overflow-hidden rounded-control border-2 border-ink", toneBg[book.tone], className)}
      style={{ width, height }}
    >
      {source ? (
        <Image source={source} contentFit="cover" transition={200} style={{ flex: 1 }} />
      ) : (
        small ? (
          <View className="flex-1 items-center justify-center">
            <Icon name={hasReading(book) ? "book.fill" : "headphones"} size={24} tone="onAccent" />
          </View>
        ) : (
          <View className="flex-1 justify-between p-item">
            <T className="font-display text-[18px] leading-[21px] text-on-accent" numberOfLines={5}>
              {book.title}
            </T>
            <T className="font-sans-bold text-[12px] leading-[16px] text-on-accent" numberOfLines={2}>
              {book.author ?? "Auteur inconnu"}
            </T>
          </View>
        )
      )}
    </View>
  );
}

type ProgressProps = { value: number; tone?: Tone | "ink"; label?: string; className?: string };

export function ProgressBar({ value, tone = "ink", label, className }: ProgressProps) {
  const pct = Math.max(0, Math.min(1, value));
  const fill = tone === "ink" ? "bg-on-accent" : toneBg[tone];
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      className={cn("h-[12px] overflow-hidden rounded-full border-2 border-ink bg-track", className)}
    >
      <View className={cn("h-full", fill)} style={{ width: `${pct * 100}%` }} />
    </View>
  );
}
