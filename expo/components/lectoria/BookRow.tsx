import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import type { Book } from "@/lib/catalog";
import { useI18n } from "@/lib/i18n";

import { BookCover, FormatBadges } from "./Book";
import { Icon } from "./Icon";
import { T } from "./T";

/** One book on a line: cover, title, author, formats. The whole row opens the book. */
export function BookRow({ book, detail, trailing }: { book: Book; detail?: string; trailing?: ReactNode }) {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${book.title}, ${book.author ?? t("common.unknownAuthor")}`}
      onPress={() => router.push({ pathname: "/book/[id]", params: { id: book.id } })}
      className="flex-row items-center gap-item rounded-control py-stack active:bg-secondary"
    >
      <BookCover book={book} width={56} />
      <View className="flex-1 gap-inline">
        <T variant="heading" numberOfLines={2}>
          {book.title}
        </T>
        <T variant="caption" numberOfLines={1}>
          {detail ?? book.author ?? t("common.unknownAuthor")}
        </T>
        <FormatBadges formats={book.formats} />
      </View>
      {trailing ?? <Icon name="chevron.right" size={20} tone="muted" />}
    </Pressable>
  );
}
