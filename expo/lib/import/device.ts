// What the phone does for an import: choose a file, read it, keep it. `device.web.ts` is Quick view's version.
import { requireOptionalNativeModule } from "expo";
import type * as PickerModule from "expo-document-picker";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import { Platform } from "react-native";

import { isAudio, type Format } from "../catalog";
import { createAbortError } from "./copy-stream";

// The file chooser is a native part: a phone whose app has not been updated yet does not have it.
const Picker: typeof PickerModule | null = requireOptionalNativeModule("ExpoDocumentPicker") ? require("expo-document-picker") : null;
const COPY_CHUNK_SIZE = 64 * 1024;

export type Picked = { name: string; size: number | undefined; mime: string | undefined; uri: string };
export type StagedCover = { preview: string; bytes: Uint8Array; mime: string };
export type KeepOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: { copied: number; total: number }) => void;
};

/** False when this phone cannot open the file chooser yet. */
export const canPick = !!Picker;
/** True where the chosen file itself is kept (the phone); false in Quick view. */
export const keepsFiles = true;

/** Opens the phone's file chooser. An empty list means the user backed out. */
export async function pickFiles(type: "any" | "image" | "audio" = "any", multiple = false): Promise<Picked[]> {
  if (!Picker) return [];
  const result = await Picker.getDocumentAsync({
    type: type === "image" ? "image/*" : type === "audio" ? "audio/*" : "*/*",
    // Expo Go's picker cache belongs to the host app, not this experience's file sandbox.
    // Keep Android's granted content URI and copy it into our own cache before reading it.
    copyToCacheDirectory: Platform.OS !== "android",
    multiple,
  });
  if (result.canceled) return [];
  const picked: Picked[] = [];
  try {
    for (const asset of result.assets) {
      const cached = new File(
        Paths.cache,
        `lectoria-import-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`,
      );
      try {
        await new File(asset.uri).copy(cached);
        picked.push({
          name: asset.name,
          size: cached.size ?? asset.size,
          mime: asset.mimeType,
          uri: cached.uri,
        });
      } catch (error) {
        if (cached.exists) cached.delete();
        throw error;
      }
    }
    return picked;
  } catch (error) {
    const cleanupErrors: unknown[] = [];
    for (const file of picked) {
      try {
        discardPicked(file);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    if (cleanupErrors.length) throw new AggregateError([error, ...cleanupErrors], "La sélection a échoué et certains fichiers temporaires n’ont pas pu être supprimés.");
    throw error;
  }
}

/** Opens the phone's file chooser for one file. Null when the user backs out. */
export async function pickFile(imagesOnly = false): Promise<Picked | null> {
  return (await pickFiles(imagesOnly ? "image" : "any"))[0] ?? null;
}

/** Removes the private cache copy made for inspection and import. */
export function discardPicked(picked: Picked | null) {
  if (!picked) return;
  const file = new File(picked.uri);
  if (file.exists) file.delete();
}

/** Use only for bounded metadata reads, never for audio or large documents. */
export async function readBytes(picked: Picked): Promise<Uint8Array> {
  return new File(picked.uri).bytes();
}

export async function readPrefix(picked: Picked, length: number): Promise<Uint8Array> {
  const handle = new File(picked.uri).open(FileMode.ReadOnly);
  try {
    return await handle.readBytes(length);
  } finally {
    handle.close();
  }
}

function folder(name: string): Directory {
  const dir = new Directory(Paths.document, name);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

const extOf = (mime: string) => (mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : mime === "image/gif" ? "gif" : "jpg");

/** Writes a found cover where the review form can show it. */
export async function stageCover(bytes: Uint8Array, mime: string): Promise<StagedCover> {
  const file = new File(Paths.cache, `lectoria-cover-${Date.now()}.${extOf(mime)}`);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  return { preview: file.uri, bytes, mime };
}

export function discardCover(cover: StagedCover | null) {
  if (!cover) return;
  const file = new File(cover.preview);
  if (file.exists) file.delete();
}

async function copyWithProgress(source: File, target: File, options: KeepOptions) {
  const total = source.size;
  const reader = source.open(FileMode.ReadOnly);
  let writer: ReturnType<typeof target.open> | undefined;
  let copied = 0;
  options.onProgress?.({ copied, total });
  try {
    writer = target.open(FileMode.WriteOnly);
    while (copied < total) {
      if (options.signal?.aborted) throw createAbortError();
      const bytes = await reader.readBytes(Math.min(COPY_CHUNK_SIZE, total - copied));
      if (bytes.length === 0) break;
      if (options.signal?.aborted) throw createAbortError();
      await writer.writeBytes(bytes);
      copied += bytes.length;
      options.onProgress?.({ copied, total });
    }
  } finally {
    try {
      writer?.close();
    } finally {
      reader.close();
    }
  }
  if (copied !== total || target.size !== total) throw new Error("La copie du fichier est incomplète.");
}

/** Copies to a temporary persistent path, verifies it, then promotes it to the final path. */
export async function keep(
  picked: Picked,
  id: string,
  extension: string,
  cover: StagedCover | null,
  options: KeepOptions = {},
): Promise<{ uri: string; cover: string | null; coverDropped: boolean; size: number }> {
  const books = folder("books");
  const target = new File(books, `${id}.${extension}`);
  const pending = new File(books, `${id}.${extension}.partial`);
  if (pending.exists) pending.delete();
  pending.create();
  let coverFile: File | undefined;
  try {
    await copyWithProgress(new File(picked.uri), pending, options);
    if (options.signal?.aborted) throw createAbortError();
    await pending.move(target);
    let coverPath: string | null = null;
    if (cover) {
      const name = `${id}.${extOf(cover.mime)}`;
      coverFile = new File(folder("covers"), name);
      coverFile.create();
      await coverFile.write(cover.bytes);
      coverPath = `doc:covers/${name}`;
    }
    return { uri: `doc:books/${id}.${extension}`, cover: coverPath, coverDropped: false, size: target.size };
  } catch (error) {
    const cleanupErrors: unknown[] = [];
    for (const file of [pending, target, coverFile]) {
      if (!file?.exists) continue;
      try {
        file.delete();
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    if (cleanupErrors.length) {
      throw new AggregateError([error, ...cleanupErrors], "L’import a échoué et les fichiers temporaires n’ont pas tous pu être nettoyés.");
    }
    throw error;
  }
}

/** The address to open for a stored path. */
export function resolveStored(path: string): string {
  return path.startsWith("doc:") ? new File(Paths.document, path.slice(4)).uri : path;
}

export async function hasStoredFile(path: string | null): Promise<boolean> {
  if (!path?.startsWith("doc:")) return false;
  const file = new File(Paths.document, path.slice(4));
  return file.exists && file.size > 0;
}

export async function openStoredAudio(
  path: string | null,
  format: Format,
  options: { allowMissing?: boolean } = {},
): Promise<{ uri: string; release: () => void; error?: string }> {
  if (!isAudio(format)) {
    throw new Error("Le format de ce fichier n’est pas pris en charge par le lecteur audio.");
  }
  if (!path) {
    throw new Error("Le fichier audio est introuvable sur cet appareil. Réimportez-le depuis la bibliothèque.");
  }
  if (!(await hasStoredFile(path))) {
    const error = "Le fichier audio est introuvable sur cet appareil. Réimportez-le depuis la bibliothèque.";
    if (!options.allowMissing || !path.startsWith("doc:")) throw new Error(error);
    return { uri: resolveStored(path), release: () => {}, error };
  }
  return { uri: resolveStored(path), release: () => {} };
}

/** Deletes kept files, quietly: a file already gone is not an error. */
export function forget(paths: (string | null)[]) {
  for (const path of paths) {
    if (!path?.startsWith("doc:")) continue;
    const file = new File(Paths.document, path.slice(4));
    if (file.exists) file.delete();
  }
}
