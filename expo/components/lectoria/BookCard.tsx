import { router } from "expo-router";
import { Pressable, View } from "react-native";

import type { Book } from "@/lib/catalog";
import { cn } from "@/lib/utils";

import { BookCover, FormatBadges } from "./Book";
import { T } from "./T";

type Props = {
  book: Book;
  width?: number;
  className?: string;
};

export function BookCard({ book, width = 150, className }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${book.title}, ${book.author ?? "Auteur inconnu"}`}
      onPress={() => router.push({ pathname: "/book/[id]", params: { id: book.id } })}
      className={cn("gap-stack", className)}
      style={{ width }}
    >
      <BookCover book={book} width={width} lift />
      <T variant="heading" numberOfLines={2}>
        {book.title}
      </T>
      {book.author ? (
        <T variant="caption" numberOfLines={1}>
          {book.author}
        </T>
      ) : null}
      <View>
        <FormatBadges formats={book.formats} />
      </View>
    </Pressable>
  );
}
