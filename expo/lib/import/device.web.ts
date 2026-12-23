// Quick view's version of `device.ts`: the browser hands over the file, but nothing can copy it for good.
import * as Picker from "expo-document-picker";

export type Picked = { name: string; size: number | undefined; mime: string | undefined; uri: string; file?: Blob };
export type StagedCover = { preview: string; bytes: Uint8Array; mime: string };

export const canPick = true;
export const keepsFiles = false;

/** Covers above this size are not kept in Quick view, whose storage is small. */
const MAX_COVER = 250 * 1024;

export async function pickFile(): Promise<Picked | null> {
  const result = await Picker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: false, multiple: false });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { name: asset.name, size: asset.size, mime: asset.mimeType, uri: asset.uri, file: asset.file } : null;
}

export async function readBytes(picked: Picked): Promise<Uint8Array> {
  const buffer = picked.file ? await picked.file.arrayBuffer() : await (await fetch(picked.uri)).arrayBuffer();
  return new Uint8Array(buffer);
}

function dataUri(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function stageCover(bytes: Uint8Array, mime: string): Promise<StagedCover> {
  return { preview: URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })), bytes, mime };
}

export async function keep(_picked: Picked, _id: string, _extension: string, cover: StagedCover | null): Promise<{ uri: string | null; cover: string | null; coverDropped: boolean }> {
  const small = cover && cover.bytes.length <= MAX_COVER;
  return { uri: null, cover: cover && small ? dataUri(cover.bytes, cover.mime) : null, coverDropped: !!cover && !small };
}

export function resolveStored(path: string): string {
  return path;
}

export function forget(_paths: (string | null)[]) {}
