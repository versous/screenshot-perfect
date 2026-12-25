import { Image } from "expo-image";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadges } from "@/components/lectoria/Book";
import { BookRow } from "@/components/lectoria/BookRow";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { ActionSheet, Chip, SearchField } from "@/components/lectoria/Controls";
import { CustomModal } from "@/components/lectoria/CustomModal";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { useToast } from "@/components/ui/Toast";
import { type Book, countBy, filterByFormat, filterByStatus, type FormatFilter, type StatusFilter, isPaired, searchBooks, sortBooks, type SortKey } from "@/lib/catalog";
import { useColumns } from "@/lib/layout";
import { removeBook, restoreSamples, useLibrary } from "@/lib/library";

type View3 = "books" | "collections" | "categories";
type Group = { kind: "collection" | "category"; name: string };

const FORMATS: { key: FormatFilter; label: string }[] = [
  { key: "all", label: "Tous" },
  { key: "EPUB", label: "EPUB" },
  { key: "PDF", label: "PDF" },
  { key: "CBZ", label: "CBZ" },
  { key: "audio", label: "Audio" },
];
const SORTS: { key: SortKey; label: string }[] = [
  { key: "added", label: "date d'ajout" },
  { key: "title", label: "titre" },
  { key: "author", label: "auteur" },
  { key: "opened", label: "dernière lecture" },
  { key: "progress", label: "progression" },
];
const UNSORTED = "Sans catégorie";

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { books } = useLibrary();
  const toast = useToast();
  const { columns, width } = useColumns(150, 16);
  const [view, setView] = useState<View3>("books");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<FormatFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [display, setDisplay] = useState<"grid" | "list">("grid");
  const [sort, setSort] = useState<SortKey>("added");
  const [group, setGroup] = useState<Group | null>(null);
  const [menu, setMenu] = useState<Book | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Book | null>(null);

  const shown = useMemo(() => {
    let list = filterByFormat(books, format);
    list = filterByStatus(list, status);
    if (group?.kind === "collection") list = list.filter((b) => b.collections.includes(group.name));
    if (group?.kind === "category") list = list.filter((b) => (b.category ?? UNSORTED) === group.name);
    if (query.trim()) list = searchBooks(list, query);
    return sortBooks(list, sort);
  }, [books, format, status, group, query, sort]);

  const collections = useMemo(() => countBy(books, (b) => b.collections), [books]);
  const categories = useMemo(() => countBy(books, (b) => [b.category ?? UNSORTED]), [books]);
  const filtered = format !== "all" || status !== "all" || !!group || !!query.trim();
  const clearFilters = () => {
    setFormat("all");
    setStatus("all");
    setGroup(null);
    setQuery("");
  };

  const groups = view === "collections" ? collections : categories;

  const header = (
    <View className="gap-item pb-inset">
      <View className="flex-row items-center gap-item">
        <T variant="display" accessibilityRole="header" className="flex-1" numberOfLines={1}>
          Bibliothèque
        </T>
        <IconButton icon="plus" label="Importer un livre" tone="tangerine" onPress={() => router.push("/import")} />
      </View>
      {books.length > 0 ? (
        <>
          <SearchField value={query} onChangeText={setQuery} placeholder="Chercher dans ma bibliothèque" />
          <View className="flex-row flex-wrap gap-stack">
            <Chip label="Livres" selected={view === "books"} onPress={() => setView("books")} />
            <Chip label="Collections" selected={view === "collections"} onPress={() => setView("collections")} />
            <Chip label="Catégories" selected={view === "categories"} onPress={() => setView("categories")} />
          </View>
          {view === "books" ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={{ marginHorizontal: -20 }}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
              >
                {FORMATS.map((f) => (
                  <Chip
                    key={f.key}
                    label={f.label}
                    icon={f.key === "audio" ? "headphones" : undefined}
                    selected={format === f.key}
                    accessibilityLabel={`Format : ${f.label}`}
                    onPress={() => setFormat(f.key)}
                  />
                ))}
              </ScrollView>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={{ marginHorizontal: -20 }}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
              >
                {([
                  ["all", "Tous les états"],
                  ["current", "En cours"],
                  ["finished", "Terminés"],
                ] as const).map(([key, label]) => (
                  <Chip
                    key={key}
                    label={label}
                    selected={status === key}
                    onPress={() => setStatus(key)}
                  />
                ))}
              </ScrollView>
              {group ? (
                <View className="flex-row">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer le filtre ${group.name}`}
                    onPress={() => setGroup(null)}
                    className="min-h-[44px] flex-row items-center gap-stack rounded-full border-2 border-ink bg-sun px-inset active:opacity-70"
                  >
                    <T variant="strong" className="text-on-accent">
                      {group.name}
                    </T>
                    <Icon name="xmark" size={16} tone="onAccent" />
                  </Pressable>
                </View>
              ) : null}
              <View className="flex-row items-center justify-between">
                <T variant="caption">
                  {shown.length} {shown.length > 1 ? "livres" : "livre"}
                </T>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Trier, actuellement par ${SORTS.find((s) => s.key === sort)?.label}`}
                  onPress={() => setSort(SORTS[(SORTS.findIndex((s) => s.key === sort) + 1) % SORTS.length].key)}
                  className="min-h-[44px] flex-row items-center gap-inline active:opacity-60"
                >
                  <Icon name="arrow.up.arrow.down" size={18} />
                  <T variant="strong">Tri : {SORTS.find((s) => s.key === sort)?.label}</T>
                </Pressable>
                <View className="flex-row">
                  <IconButton
                    icon="square.grid.2x2"
                    label="Afficher en grille"
                    tone={display === "grid" ? "sun" : "card"}
                    onPress={() => setDisplay("grid")}
                  />
                  <IconButton
                    icon="list.bullet"
                    label="Afficher en liste"
                    tone={display === "list" ? "sun" : "card"}
                    onPress={() => setDisplay("list")}
                  />
                </View>
              </View>
            </>
          ) : (
            <View className="gap-item pt-inline">
              {groups.length === 0 ? (
                <T variant="body" className="text-muted-foreground">
                  Aucune collection pour l'instant. Ajoutez un livre à une collection depuis son menu.
                </T>
              ) : (
                groups.map((g, i) => (
                  <Block
                    key={g.name}
                    onPress={() => {
                      setGroup({ kind: view === "collections" ? "collection" : "category", name: g.name });
                      setView("books");
                    }}
                    accessibilityLabel={`${g.name}, ${g.count} ${g.count > 1 ? "livres" : "livre"}`}
                    className="min-h-[64px] flex-row items-center gap-item px-inset py-item"
                  >
                    <View
                      className={`h-[40px] w-[40px] items-center justify-center rounded-control border-2 border-ink ${["bg-sun", "bg-teal", "bg-tangerine", "bg-magenta"][i % 4]}`}
                    >
                      <Icon name={view === "collections" ? "folder.fill" : "tag.fill"} size={20} tone="onAccent" />
                    </View>
                    <View className="flex-1">
                      <T variant="heading" numberOfLines={1}>
                        {g.name}
                      </T>
                      <T variant="caption">
                        {g.count} {g.count > 1 ? "livres" : "livre"}
                      </T>
                    </View>
                    <Icon name="chevron.right" size={20} />
                  </Block>
                ))
              )}
            </View>
          )}
        </>
      ) : null}
    </View>
  );

  const empty =
    books.length === 0 ? (
      <View className="items-center gap-item pt-group">
        <View className="overflow-hidden rounded-hero border-2 border-ink">
          <Image source={require("../../assets/logo.png")} style={{ width: 120, height: 120 }} contentFit="cover" />
        </View>
        <T variant="title" className="mt-item text-center">
          Aucun livre pour l'instant
        </T>
        <T variant="body" className="text-center text-muted-foreground">
          Vos EPUB, PDF, CBZ et livres audio apparaîtront ici.
        </T>
        <NBButton label="Importer un livre" icon="plus" tone="tangerine" onPress={() => router.push("/import")} outerClassName="mt-item self-stretch" />
        <NBButton label="Remettre les livres d'exemple" tone="card" onPress={restoreSamples} outerClassName="self-stretch" />
      </View>
    ) : view === "books" ? (
      <View className="items-center gap-item pt-group">
        <T variant="title" className="text-center">
          Aucun livre ne correspond
        </T>
        <T variant="body" className="text-center text-muted-foreground">
          Essayez un autre mot ou retirez un filtre.
        </T>
        {filtered ? <NBButton label="Effacer les filtres" tone="card" onPress={clearFilters} outerClassName="mt-item" /> : null}
      </View>
    ) : undefined;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <FlatList
        key={`${display}-${columns}`}
        className="flex-1 bg-background"
        data={view === "books" ? shown : []}
        keyExtractor={(b) => b.id}
        numColumns={display === "grid" ? columns : 1}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        columnWrapperStyle={display === "grid" && columns > 1 ? { gap: 16 } : undefined}
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 32, rowGap: 20 }}
        renderItem={({ item }) => (
          display === "list" ? (
          <View className="flex-row items-center">
            <View className="flex-1">
              <BookRow
                book={item}
                trailing={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Actions pour ${item.title}`}
                    onPress={() => setMenu(item)}
                    className="h-[44px] w-[44px] items-center justify-center rounded-full active:bg-secondary"
                  >
                    <Icon name="ellipsis" size={22} />
                  </Pressable>
                }
              />
            </View>
          </View>
          ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${item.author ?? "auteur inconnu"}`}
            onPress={() => router.push({ pathname: "/book/[id]", params: { id: item.id } })}
            style={{ width }}
            className="gap-stack active:opacity-80"
          >
            <BookCover book={item} width={width} lift />
            <View className="flex-row items-start">
              <View className="flex-1 gap-inline pt-inline">
                <T variant="heading" numberOfLines={2}>
                  {item.title}
                </T>
                <T variant="caption" numberOfLines={1}>
                  {item.author ?? "Auteur inconnu"}
                </T>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Actions pour ${item.title}`}
                onPress={() => setMenu(item)}
                className="h-[44px] w-[44px] items-center justify-center rounded-full active:bg-secondary"
              >
                <Icon name="ellipsis" size={22} />
              </Pressable>
            </View>
            <FormatBadges formats={item.formats} />
          </Pressable>
          )
        )}
      />
      <ActionSheet
        visible={!!menu}
        title={menu?.title ?? ""}
        subtitle={menu?.author ?? "Auteur inconnu"}
        onClose={() => setMenu(null)}
        actions={
          menu
            ? [
                {
                  label: "Voir la fiche du livre",
                  icon: "book",
                  onPress: () => router.push({ pathname: "/book/[id]", params: { id: menu.id } }),
                },
                { label: "Ajouter à une collection", icon: "folder", onPress: () => router.push("/collections") },
                {
                  label: isPaired(menu) ? "Gérer la version associée" : "Associer une autre version",
                  icon: "link",
                  onPress: () => router.push("/import"),
                },
                {
                  label: "Retirer de la bibliothèque",
                  icon: "trash",
                  destructive: true,
                  onPress: () => {
                    setRemoveTarget(menu);
                  },
                },
              ]
            : []
        }
      />
      <CustomModal visible={!!removeTarget} title="Retirer ce livre ?" onClose={() => setRemoveTarget(null)}>
        <T variant="body" className="pb-item">
          Le livre sera retiré de la bibliothèque. Son fichier restera conservé sur cet appareil.
        </T>
        <View className="gap-stack">
          <NBButton
            label="Retirer le livre"
            tone="tangerine"
            onPress={() => {
              if (!removeTarget) return;
              const undo = removeBook(removeTarget.id);
              toast.show({ message: "Livre retiré", action: { label: "Annuler", onPress: undo } });
              setRemoveTarget(null);
            }}
          />
          <NBButton label="Annuler" tone="card" onPress={() => setRemoveTarget(null)} />
        </View>
      </CustomModal>
    </KeyboardAvoidingView>
  );
}
