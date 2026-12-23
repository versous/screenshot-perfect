import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookRow } from "@/components/lectoria/BookRow";
import { Chip, SearchField, SectionTitle } from "@/components/lectoria/Controls";
import { T } from "@/components/lectoria/T";
import { countBy, searchBooks, type SearchScope } from "@/lib/catalog";
import { readable } from "@/lib/layout";
import { useLibrary } from "@/lib/library";

const SCOPES: { key: SearchScope; label: string }[] = [
  { key: "all", label: "Tout" },
  { key: "title", label: "Titres" },
  { key: "author", label: "Auteurs" },
  { key: "category", label: "Catégories" },
  { key: "collection", label: "Collections" },
];
const TONES = ["sun", "teal", "tangerine", "magenta"] as const;

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const { books } = useLibrary();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");

  const results = useMemo(() => searchBooks(books, query, scope), [books, query, scope]);
  const categories = useMemo(() => countBy(books, (b) => (b.category ? [b.category] : [])), [books]);
  const collections = useMemo(() => countBy(books, (b) => b.collections), [books]);
  const authors = useMemo(() => countBy(books, (b) => (b.author ? [b.author] : [])), [books]);
  const searching = query.trim().length > 0;
  const look = (text: string, next: SearchScope) => {
    setQuery(text);
    setScope(next);
  };

  const header = (
    <View className="gap-item pb-item">
      <T variant="display" accessibilityRole="header">
        Recherche
      </T>
      <SearchField value={query} onChangeText={setQuery} placeholder="Titre, auteur, catégorie, collection" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
      >
        {SCOPES.map((s) => (
          <Chip key={s.key} label={s.label} selected={scope === s.key} onPress={() => setScope(s.key)} accessibilityLabel={`Chercher dans : ${s.label}`} />
        ))}
      </ScrollView>
      {searching ? (
        <T variant="caption" className="pt-inline">
          {results.length} {results.length > 1 ? "résultats" : "résultat"}
        </T>
      ) : books.length === 0 ? (
        <T variant="body" className="pt-item text-muted-foreground">
          Votre bibliothèque est vide : importez un livre pour pouvoir le retrouver ici.
        </T>
      ) : (
        <View className="pt-item">
          {categories.length > 0 ? (
            <>
              <SectionTitle>Catégories</SectionTitle>
              <View className="flex-row flex-wrap gap-item pb-group pt-inline">
                {categories.map((c, i) => (
                  <Block
                    key={c.name}
                    tone={TONES[i % TONES.length]}
                    onPress={() => look(c.name, "category")}
                    accessibilityLabel={`Catégorie ${c.name}, ${c.count} ${c.count > 1 ? "livres" : "livre"}`}
                    outerClassName="min-w-[150px] flex-1"
                    className="min-h-[76px] justify-between p-item"
                  >
                    <T variant="heading" className="text-on-accent" numberOfLines={1}>
                      {c.name}
                    </T>
                    <T variant="caption" className="font-sans-bold text-on-accent">
                      {c.count} {c.count > 1 ? "livres" : "livre"}
                    </T>
                  </Block>
                ))}
              </View>
            </>
          ) : null}
          {collections.length > 0 ? (
            <>
              <SectionTitle>Collections</SectionTitle>
              <View className="flex-row flex-wrap gap-stack pb-group pt-inline">
                {collections.map((c) => (
                  <Chip key={c.name} label={c.name} icon="folder" onPress={() => look(c.name, "collection")} />
                ))}
              </View>
            </>
          ) : null}
          {authors.length > 0 ? (
            <>
              <SectionTitle>Auteurs</SectionTitle>
              <View className="flex-row flex-wrap gap-stack pt-inline">
                {authors.map((a) => (
                  <Chip key={a.name} label={a.name} onPress={() => look(a.name, "author")} />
                ))}
              </View>
            </>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <FlatList
        className="flex-1 bg-background"
        data={results}
        keyExtractor={(b) => b.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={
          searching ? (
            <View className="items-center gap-item pt-group">
              <T variant="title" className="text-center">
                Rien trouvé pour « {query.trim()} »
              </T>
              <T variant="body" className="text-center text-muted-foreground">
                Vérifiez l'orthographe ou cherchez dans « Tout ».
              </T>
              {scope !== "all" ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setScope("all")}
                  className="min-h-[44px] justify-center rounded-full border-2 border-ink bg-card px-inset active:bg-secondary"
                >
                  <T variant="strong">Chercher partout</T>
                </Pressable>
              ) : null}
            </View>
          ) : undefined
        }
        contentContainerStyle={{ ...readable, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32 }}
        renderItem={({ item }) => (
          <BookRow book={item} detail={[item.author ?? "Auteur inconnu", item.category].filter(Boolean).join(" · ")} />
        )}
      />
    </KeyboardAvoidingView>
  );
}
