import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { BookCover, FormatBadges } from "@/components/lectoria/Book";
import { IconButton, NBButton } from "@/components/lectoria/Button";
import { CustomModal } from "@/components/lectoria/CustomModal";
import { EmptyState } from "@/components/lectoria/EmptyState";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { readable } from "@/lib/layout";
import { createCollection, deleteCollection, renameCollection, toggleCollection, useLibrary } from "@/lib/library";

export default function CollectionsScreen() {
  const insets = useSafeAreaInsets();
  const { data, books } = useLibrary();
  const collections = data.collections;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState("");
  const [renameName, setRenameName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const selected = collections.find((collection) => collection.id === selectedId) ?? null;
  const members = selected ? books.filter((book) => book.collectionIds.includes(selected.id)) : [];

  const create = () => {
    const id = createCollection(name);
    if (!id) {
      setError("Ce nom est vide ou déjà utilisé.");
      return;
    }
    setName("");
    setError(null);
    setCreateOpen(false);
    setSelectedId(id);
  };

  const rename = async () => {
    if (!selected) return;
    setRenaming(true);
    setRenameError(null);
    try {
      if (!(await renameCollection(selected.id, renameName))) {
        setRenameError("Ce nom est vide ou déjà utilisé.");
        return;
      }
      setRenameOpen(false);
    } catch (cause) {
      setRenameError(cause instanceof Error ? cause.message : "Impossible d’enregistrer le nom de la collection.");
    } finally {
      setRenaming(false);
    }
  };

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-item px-margin pb-item">
        <IconButton
          icon="chevron.left"
          label="Retour"
          tone="card"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        <T variant="title" numberOfLines={1} className="flex-1">
          Collections
        </T>
        <IconButton icon="plus" label="Créer une collection" tone="sun" onPress={() => setCreateOpen(true)} />
      </View>

      {selected ? (
        <ScrollView contentContainerStyle={{ ...readable, paddingHorizontal: 20, paddingBottom: insets.bottom + 32 }}>
          <View className="flex-row items-center gap-item pb-inset">
            <Pressable
              accessibilityRole="button"
              onPress={() => setSelectedId(null)}
              className="min-h-[44px] flex-row items-center gap-inline"
            >
              <Icon name="chevron.left" size={18} />
              <T variant="strong">Toutes les collections</T>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Renommer ${selected.name}`}
              onPress={() => {
                setRenameName(selected.name);
                setRenameError(null);
                setRenameOpen(true);
              }}
              className="ml-auto h-[44px] w-[44px] items-center justify-center rounded-full active:bg-secondary"
            >
              <Icon name="pencil" size={22} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Supprimer ${selected.name}`}
              onPress={() => setDeleteOpen(true)}
              className="h-[44px] w-[44px] items-center justify-center rounded-full active:bg-secondary"
            >
              <Icon name="trash" size={22} tone="destructive" />
            </Pressable>
          </View>
          <T variant="title" accessibilityRole="header">
            {selected.name}
          </T>
          <T variant="caption" className="pt-inline">
            {members.length} {members.length > 1 ? "livres" : "livre"}
          </T>

          {members.length === 0 ? (
            <EmptyState title="Collection vide" description="Ajoutez des livres depuis la liste ci-dessous." />
          ) : (
            <View className="gap-item pt-inset">
              {members.map((book) => (
                <Pressable
                  key={book.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: "/book/[id]", params: { id: book.id } })}
                  className="flex-row items-center gap-item rounded-control active:opacity-70"
                >
                  <BookCover book={book} width={56} />
                  <View className="flex-1 gap-inline">
                    <T variant="heading" numberOfLines={2}>
                      {book.title}
                    </T>
                    <T variant="caption">{book.author ?? "Auteur inconnu"}</T>
                    <FormatBadges formats={book.formats} />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer ${book.title} de ${selected.name}`}
                    onPress={() => toggleCollection(book.id, selected.id)}
                    className="h-[44px] w-[44px] items-center justify-center rounded-full border-2 border-ink bg-card"
                  >
                    <Icon name="minus" size={18} />
                  </Pressable>
                </Pressable>
              ))}
            </View>
          )}

          <T variant="title" accessibilityRole="header" className="pt-group">
            Ajouter des livres
          </T>
          <View className="gap-stack pt-inset">
            {books
              .filter((book) => !book.collectionIds.includes(selected.id))
              .map((book) => (
                <Pressable
                  key={book.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Ajouter ${book.title} à ${selected.name}`}
                  onPress={() => toggleCollection(book.id, selected.id)}
                  className="min-h-[56px] flex-row items-center gap-item rounded-control border-2 border-ink bg-card px-item active:opacity-70"
                >
                  <BookCover book={book} width={44} />
                  <T variant="strong" numberOfLines={2} className="flex-1">
                    {book.title}
                  </T>
                  <Icon name="plus" size={20} />
                </Pressable>
              ))}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ ...readable, paddingHorizontal: 20, paddingBottom: insets.bottom + 32 }}>
          {collections.length === 0 ? (
            <EmptyState
              title="Aucune collection"
              description="Créez une collection pour organiser votre bibliothèque locale."
              actionLabel="Créer une collection"
              onAction={() => setCreateOpen(true)}
            />
          ) : (
            <View className="gap-item">
              {collections.map((collection) => {
                const count = books.filter((book) => book.collectionIds.includes(collection.id)).length;
                return (
                  <Block
                    key={collection.id}
                    tone="card"
                    onPress={() => setSelectedId(collection.id)}
                    accessibilityLabel={`${collection.name}, ${count} ${count > 1 ? "livres" : "livre"}`}
                    className="min-h-[72px] flex-row items-center gap-item px-inset"
                  >
                    <View className="h-[44px] w-[44px] items-center justify-center rounded-control border-2 border-ink bg-teal">
                      <Icon name="folder.fill" size={22} tone="onAccent" />
                    </View>
                    <View className="flex-1">
                      <T variant="heading" numberOfLines={1}>
                        {collection.name}
                      </T>
                      <T variant="caption">
                        {count} {count > 1 ? "livres" : "livre"}
                      </T>
                    </View>
                    <Icon name="chevron.right" size={20} />
                  </Block>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      <CustomModal visible={createOpen} title="Nouvelle collection" onClose={() => setCreateOpen(false)}>
        <View className="gap-item">
          <TextInput
            value={name}
            onChangeText={(text) => {
              setName(text);
              setError(null);
            }}
            placeholder="Nom de la collection"
            accessibilityLabel="Nom de la collection"
            className="min-h-[50px] rounded-control border-2 border-ink bg-card px-item font-sans text-[16px] text-foreground"
          />
          {error ? <T variant="caption" className="text-destructive">{error}</T> : null}
          <NBButton label="Créer" tone="sun" onPress={create} disabled={!name.trim()} />
        </View>
      </CustomModal>

      <CustomModal visible={renameOpen} title="Renommer la collection" onClose={() => setRenameOpen(false)}>
        <View className="gap-item">
          <TextInput
            value={renameName}
            onChangeText={(text) => {
              setRenameName(text);
              setRenameError(null);
            }}
            placeholder="Nom de la collection"
            accessibilityLabel="Nom de la collection"
            className="min-h-[50px] rounded-control border-2 border-ink bg-card px-item font-sans text-[16px] text-foreground"
          />
          {renameError ? <T variant="caption" className="text-destructive">{renameError}</T> : null}
          <NBButton label="Enregistrer" tone="sun" onPress={() => void rename()} loading={renaming} disabled={!renameName.trim() || renaming} />
          <NBButton label="Annuler" tone="card" onPress={() => setRenameOpen(false)} disabled={renaming} />
        </View>
      </CustomModal>

      <CustomModal visible={deleteOpen} title="Supprimer la collection ?" onClose={() => setDeleteOpen(false)}>
        <T variant="body" className="pb-item">
          Les livres et leurs fichiers resteront dans la bibliothèque.
        </T>
        <View className="gap-stack">
          <NBButton
            label="Supprimer la collection"
            tone="tangerine"
            onPress={() => {
              if (selected) deleteCollection(selected.id);
              setDeleteOpen(false);
              setSelectedId(null);
            }}
          />
          <NBButton label="Annuler" tone="card" onPress={() => setDeleteOpen(false)} />
        </View>
      </CustomModal>
    </View>
  );
}
