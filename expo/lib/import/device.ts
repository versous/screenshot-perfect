// What the phone does for an import: choose a file, read it, keep it. `device.web.ts` is Quick view's version.
import { requireOptionalNativeModule } from "expo";
import type * as PickerModule from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";

// The file chooser is a native part: a phone whose app has not been updated yet does not have it.
const Picker: typeof PickerModule | null = requireOptionalNativeModule("ExpoDocumentPicker") ? require("expo-document-picker") : null;

export type Picked = { name: string; size: number | undefined; mime: string | undefined; uri: string };
export type StagedCover = { preview: string; bytes: Uint8Array; mime: string };

/** False when this phone cannot open the file chooser yet. */
export const canPick = !!Picker;
/** True where the chosen file itself is kept (the phone); false in Quick view. */
export const keepsFiles = true;

/** Opens the phone's file chooser. Null when the user backs out. */
export async function pickFile(): Promise<Picked | null> {
  if (!Picker) return null;
  const result = await Picker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { name: asset.name, size: asset.size, mime: asset.mimeType, uri: asset.uri } : null;
}

/** The whole file in memory: only for files small enough to analyse, never for large audio. */
export async function readBytes(picked: Picked): Promise<Uint8Array> {
  return new File(picked.uri).bytes();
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
  file.write(bytes);
  return { preview: file.uri, bytes, mime };
}

/**
 * Moves the chosen file and its cover into Lectoria's own folder. The stored paths are relative (`doc:books/…`):
 * the folder's full address changes when the app is updated.
 */
export async function keep(picked: Picked, id: string, extension: string, cover: StagedCover | null): Promise<{ uri: string | null; cover: string | null; coverDropped: boolean }> {
  const target = new File(folder("books"), `${id}.${extension}`);
  new File(picked.uri).move(target);
  let coverPath: string | null = null;
  if (cover) {
    const name = `${id}.${extOf(cover.mime)}`;
    const file = new File(folder("covers"), name);
    file.create();
    file.write(cover.bytes);
    coverPath = `doc:covers/${name}`;
  }
  return { uri: `doc:books/${id}.${extension}`, cover: coverPath, coverDropped: false };
}

/** The address to open for a stored path. */
export function resolveStored(path: string): string {
  return path.startsWith("doc:") ? new File(Paths.document, path.slice(4)).uri : path;
}

/** Deletes kept files, quietly: a file already gone is not an error. */
export function forget(paths: (string | null)[]) {
  for (const path of paths) {
    if (!path?.startsWith("doc:")) continue;
    try {
      const file = new File(Paths.document, path.slice(4));
      if (file.exists) file.delete();
    } catch {
      // Nothing to clean.
    }
  }
}
