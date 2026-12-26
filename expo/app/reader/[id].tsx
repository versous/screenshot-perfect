import { Reader, ReaderProvider, Themes, useReader, type Section } from "@epubjs-react-native/core";
import { useFileSystem } from "@epubjs-react-native/expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Block } from "@/components/lectoria/Block";
import { IconButton } from "@/components/lectoria/Button";
import { CustomModal } from "@/components/lectoria/CustomModal";
import { Icon } from "@/components/lectoria/Icon";
import { T } from "@/components/lectoria/T";
import { hasStoredFile, resolveStored } from "@/lib/import/device";
import { markOpened, setReadProgress, setReaderFontSize, setReaderTheme, useBook, useLibrary } from "@/lib/library";
import { READER_FONT_SIZES, type ReaderFontSize, type ReaderTheme } from "@/lib/library-storage";

const FILE_CHECK_TIMEOUT_MS = 10_000;
const READER_OPEN_TIMEOUT_MS = 60_000;

export default function ReaderScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = useBook(id);
  const { readerTheme, readerFontSize } = useLibrary();
  const [stored, setStored] = useState<boolean | null>(null);
  const [fileCheckError, setFileCheckError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [readerAttempt, setReaderAttempt] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [toc, setToc] = useState<Section[]>([]);
  const [chapter, setChapter] = useState<Section | null>(null);
  const epubFile = book?.files.find((file) => file.format === "EPUB" && file.availability === "available") ?? null;
  const uri = epubFile?.uri ? resolveStored(epubFile.uri) : null;

  useEffect(() => {
    markOpened(id);
  }, [id]);

  useEffect(() => {
    let active = true;
    let settled = false;
    setStored(null);
    setFileCheckError(null);

    if (!uri) {
      setStored(false);
      return () => {
        active = false;
      };
    }

    const timeout = setTimeout(() => {
      if (!active) return;
      settled = true;
      setFileCheckError("La vérification du fichier EPUB a expiré. Vérifiez qu’il est toujours disponible, puis réessayez.");
    }, FILE_CHECK_TIMEOUT_MS);

    void hasStoredFile(epubFile?.uri ?? null).then((available) => {
      if (!active || settled) return;
      settled = true;
      clearTimeout(timeout);
      setStored(available);
    }).catch((cause: unknown) => {
      if (!active || settled) return;
      settled = true;
      clearTimeout(timeout);
      setFileCheckError(
        cause instanceof Error && cause.message
          ? `Impossible de vérifier l’accès au fichier EPUB : ${cause.message}`
          : "Impossible de vérifier l’accès au fichier EPUB. Réessayez ou réimportez-le.",
      );
    });
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [uri, epubFile?.uri, checkAttempt]);

  const retryFileCheck = () => {
    setStored(null);
    setFileCheckError(null);
    setCheckAttempt((attempt) => attempt + 1);
  };

  if (!book) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <T variant="title" className="text-center">Ce livre n'est plus dans la bibliothèque</T>
        <Pressable accessibilityRole="button" onPress={() => router.replace("/")} className="mt-inset min-h-[48px] justify-center rounded-control border-2 border-ink bg-card px-inset">
          <T variant="strong">Retour à l’accueil</T>
        </Pressable>
      </View>
    );
  }

  if (fileCheckError) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin" style={{ paddingTop: insets.top }}>
        <Icon name="exclamationmark.triangle.fill" size={32} tone="destructive" />
        <T variant="title" accessibilityRole="header" className="text-center">Vérification de l’EPUB impossible</T>
        <T variant="body" className="text-center text-muted-foreground">{fileCheckError}</T>
        <IconButton icon="arrow.clockwise" label="Réessayer la vérification" onPress={retryFileCheck} />
        <IconButton icon="chevron.left" label="Retour à la fiche" onPress={() => router.replace({ pathname: "/book/[id]", params: { id } })} />
      </View>
    );
  }

  if (stored === false || !epubFile || !uri) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin" style={{ paddingTop: insets.top }}>
        <Icon name="exclamationmark.triangle.fill" size={32} tone="destructive" />
        <T variant="title" accessibilityRole="header" className="text-center">EPUB indisponible</T>
        <T variant="body" className="text-center text-muted-foreground">
          Le fichier associé à ce livre est introuvable ou n'est pas valide.
        </T>
        {epubFile && uri ? <IconButton icon="arrow.clockwise" label="Revérifier le fichier" onPress={retryFileCheck} /> : null}
        <IconButton icon="chevron.left" label="Retour à la fiche" onPress={() => router.replace({ pathname: "/book/[id]", params: { id } })} />
      </View>
    );
  }

  if (stored === null) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ReaderProvider key={`${id}:${readerAttempt}`}>
      <EpubReader
        id={id}
        title={book.title}
        uri={uri}
        initialLocation={book.readPosition}
        readerTheme={readerTheme}
        fontSize={readerFontSize}
        setFontSize={setReaderFontSize}
        tocOpen={tocOpen}
        setTocOpen={setTocOpen}
        toc={toc}
        setToc={setToc}
        chapter={chapter}
        setChapter={setChapter}
        error={error}
        setError={setError}
        onRetry={() => {
          setError(null);
          setTocOpen(false);
          setToc([]);
          setChapter(null);
          setReaderAttempt((attempt) => attempt + 1);
        }}
      />
    </ReaderProvider>
  );
}

type ReaderProps = {
  id: string;
  title: string;
  uri: string;
  initialLocation?: string;
  readerTheme: ReaderTheme;
  fontSize: ReaderFontSize;
  setFontSize: (size: ReaderFontSize) => void;
  tocOpen: boolean;
  setTocOpen: (open: boolean) => void;
  toc: Section[];
  setToc: (toc: Section[]) => void;
  chapter: Section | null;
  setChapter: (chapter: Section | null) => void;
  error: string | null;
  setError: (error: string | null) => void;
  onRetry: () => void;
};

function EpubReader(props: ReaderProps) {
  const insets = useSafeAreaInsets();
  const reader = useReader();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<{ fraction: number; cfi: string } | null>(null);
  const [ready, setReady] = useState(false);
  const fontSize = props.fontSize;
  const fontSizeIndex = READER_FONT_SIZES.indexOf(fontSize);

  const adjustFontSize = (delta: number) => {
    const nextIndex = Math.max(0, Math.min(READER_FONT_SIZES.length - 1, fontSizeIndex + delta));
    const nextSize = READER_FONT_SIZES[nextIndex];
    if (nextSize !== undefined) props.setFontSize(nextSize);
  };

  useEffect(() => {
    if (ready || props.error) return;
    const timeout = setTimeout(() => {
      props.setError("L’ouverture du livre n’a pas répondu après 60 secondes. Vérifiez le fichier puis réessayez.");
    }, READER_OPEN_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [ready, props.error, props.setError]);

  const theme = useMemo(() => {
    const base = props.readerTheme === "sombre" ? Themes.DARK : props.readerTheme === "sepia" ? Themes.SEPIA : Themes.LIGHT;
    return {
      ...base,
      body: {
        ...base.body,
        "font-size": `${fontSize}%`,
        "line-height": "1.55",
      },
    };
  }, [props.readerTheme, fontSize]);

  useEffect(() => {
    reader.changeTheme(theme);
  }, [theme]);

  useEffect(() => {
    reader.changeFontSize(`${fontSize}%`);
  }, [fontSize]);

  const persist = (fraction: number, cfi: string) => {
    latest.current = { fraction, cfi };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setReadProgress(props.id, fraction, cfi), 300);
  };

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (latest.current) setReadProgress(props.id, latest.current.fraction, latest.current.cfi);
  }, [props.id]);

  const back = () => router.replace({ pathname: "/book/[id]", params: { id: props.id } });

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View className="h-[64px] flex-row items-center gap-item border-b-2 border-ink px-item" style={{ elevation: 8, zIndex: 1 }}>
        <IconButton icon="chevron.left" label="Retour à la fiche" tone="ground" depth={0} onPress={back} />
        <View className="flex-1">
          <T variant="caption" numberOfLines={1}>{props.title}</T>
          <T variant="strong" numberOfLines={1}>{props.chapter?.label ?? (ready ? "Lecture en cours" : "Chargement du chapitre…")}</T>
        </View>
        <IconButton
          icon="list.bullet"
          label={props.toc.length > 0 ? "Sommaire" : "Sommaire indisponible"}
          tone="ground"
          depth={0}
          disabled={props.toc.length === 0}
          onPress={() => props.setTocOpen(true)}
        />
      </View>

      <View className="h-[56px] flex-row items-center justify-between border-b-hairline border-ink bg-background px-item" style={{ elevation: 8, zIndex: 1 }}>
        <T variant="caption">Thème</T>
        <View className="flex-row rounded-full border-2 border-ink bg-card p-inline">
          {(["clair", "sepia", "sombre"] as ReaderTheme[]).map((themeName) => (
            <Pressable
              key={themeName}
              accessibilityRole="button"
              accessibilityLabel={`Thème ${themeName}`}
              accessibilityState={{ selected: props.readerTheme === themeName }}
              onPress={() => setReaderTheme(themeName)}
              className="h-[44px] w-[44px] items-center justify-center"
            >
              <View
                className="h-[24px] w-[24px] rounded-full border-2 border-ink"
                style={{ backgroundColor: themeName === "clair" ? "#ffffff" : themeName === "sepia" ? "#f1e3c6" : "#171717" }}
              />
            </Pressable>
          ))}
        </View>
      </View>

      <View className="flex-1" style={{ backgroundColor: props.readerTheme === "sombre" ? "#171717" : props.readerTheme === "sepia" ? "#f1e3c6" : "#ffffff" }}>
        {props.error ? (
          <View className="flex-1 items-center justify-center gap-item px-margin">
            <Icon name="exclamationmark.triangle.fill" size={32} tone="destructive" />
            <T variant="title" className="text-center">Impossible d’ouvrir cet EPUB</T>
            <T variant="body" className="text-center text-muted-foreground">{props.error}</T>
            <IconButton icon="arrow.clockwise" label="Réessayer l’ouverture" onPress={props.onRetry} />
            <IconButton icon="chevron.left" label="Retour" onPress={back} />
          </View>
        ) : (
          <Reader
            src={props.uri}
            fileSystem={useFileSystem}
            width="100%"
            height="100%"
            initialLocation={props.initialLocation}
            enableSwipe
            enableSelection={false}
            manager="continuous"
            flow="paginated"
            defaultTheme={theme}
            onReady={() => setReady(true)}
            onDisplayError={(reason) => props.setError(reason || "Le moteur EPUB n’a pas pu afficher ce livre.")}
            onLocationChange={(_total, location, progress, section) => {
              props.setChapter(section);
              persist(progress, location.start.cfi);
            }}
            onChangeSection={(section) => props.setChapter(section)}
            onNavigationLoaded={({ toc }) => props.setToc(toc)}
            renderLoadingFileComponent={() => (
              <View className="flex-1 items-center justify-center">
                <ActivityIndicator />
                <T variant="caption" className="mt-stack">Ouverture du livre…</T>
              </View>
            )}
          />
        )}
      </View>

      <View className="h-[72px] flex-row items-center justify-between border-t-2 border-ink bg-card px-item" style={{ elevation: 16, zIndex: 2 }}>
        <IconButton icon="chevron.left" label="Section précédente" tone="ground" depth={0} onPress={() => reader.goPrevious()} disabled={reader.atStart} />
        <View className="flex-row items-center gap-stack">
          <IconButton
            icon="textformat.size.smaller"
            label="Réduire la taille du texte"
            tone="ground"
            depth={0}
            disabled={fontSizeIndex === 0}
            onPress={() => adjustFontSize(-1)}
          />
          <Block tone="card" depth={0} className="h-[44px] min-w-[44px] items-center justify-center">
            <T variant="strong">{fontSize}</T>
          </Block>
          <IconButton
            icon="textformat.size.larger"
            label="Augmenter la taille du texte"
            tone="ground"
            depth={0}
            disabled={fontSizeIndex === READER_FONT_SIZES.length - 1}
            onPress={() => adjustFontSize(1)}
          />
        </View>
        <IconButton icon="chevron.right" label="Section suivante" tone="ground" depth={0} onPress={() => reader.goNext()} disabled={reader.atEnd} />
      </View>

      <CustomModal visible={props.tocOpen} title="Sommaire" onClose={() => props.setTocOpen(false)}>
        {props.toc.length === 0 ? (
          <T variant="body" className="text-muted-foreground">Aucun chapitre n’a été trouvé dans ce livre.</T>
        ) : (
          <ScrollView className="max-h-[420px]" keyboardShouldPersistTaps="handled">
            {props.toc.map((section, index) => (
              <Pressable
                key={`${section.href}-${index}`}
                accessibilityRole="button"
                onPress={() => {
                  const target = section.href.replace(/^\/+/, "");
                  reader.goToLocation(target);
                  props.setTocOpen(false);
                }}
                className="min-h-[52px] justify-center border-b-hairline border-ink px-stack active:bg-secondary"
              >
                <T variant="strong" numberOfLines={2}>{section.label}</T>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </CustomModal>

    </View>
  );
}
