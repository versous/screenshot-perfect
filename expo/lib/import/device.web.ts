import * as Picker from "expo-document-picker";

import { isAudio, type Format } from "../catalog";

export type Picked = {
  name: string;
  size: number | undefined;
  mime: string | undefined;
  uri: string;
  file?: Blob;
};
export type StagedCover = { preview: string; bytes: Uint8Array; mime: string };
export type KeepOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: { copied: number; total: number }) => void;
};

type StoredMetadata = { id: string; name: string; size: number; mime: string; chunks: number };
type Chunk = { id: string; index: number; value: Blob };

const DB_NAME = "lectoria-files";
const DB_VERSION = 1;
const FILES = "files";
const CHUNKS = "chunks";
const CHUNK_BYTES = 1024 * 1024;
const MAX_COVER = 250 * 1024;

export const canPick = true;
export const keepsFiles = true;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(FILES)) database.createObjectStore(FILES, { keyPath: "id" });
      if (!database.objectStoreNames.contains(CHUNKS)) {
        database.createObjectStore(CHUNKS, { keyPath: ["id", "index"] });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Impossible d’ouvrir le stockage des fichiers du navigateur."));
    request.onblocked = () => reject(new Error("Le stockage des fichiers est bloqué par un autre onglet."));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("L’enregistrement du fichier a été interrompu."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Impossible d’enregistrer le fichier dans le navigateur."));
  });
}

function storedId(path: string): string | null {
  return path.startsWith("idb:books/") ? path.slice("idb:books/".length) : null;
}

function dataUri(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function pickFiles(type: "any" | "image" | "audio" = "any", multiple = false): Promise<Picked[]> {
  const result = await Picker.getDocumentAsync({
    type: type === "image" ? "image/*" : type === "audio" ? "audio/*" : "*/*",
    copyToCacheDirectory: false,
    multiple,
  });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    name: asset.name,
    size: asset.size ?? asset.file?.size,
    mime: asset.mimeType,
    uri: asset.uri,
    file: asset.file,
  }));
}

export async function pickFile(imagesOnly = false): Promise<Picked | null> {
  return (await pickFiles(imagesOnly ? "image" : "any"))[0] ?? null;
}

export async function readBytes(picked: Picked): Promise<Uint8Array> {
  if (!picked.file) throw new Error("Le navigateur n’a pas fourni l’accès direct au fichier. Sélectionnez-le à nouveau.");
  return new Uint8Array(await picked.file.arrayBuffer());
}

export async function readPrefix(picked: Picked, length: number): Promise<Uint8Array> {
  if (!picked.file) throw new Error("Le navigateur n’a pas fourni l’accès direct au fichier. Sélectionnez-le à nouveau.");
  return new Uint8Array(await picked.file.slice(0, length).arrayBuffer());
}

export async function stageCover(bytes: Uint8Array, mime: string): Promise<StagedCover> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return { preview: URL.createObjectURL(new Blob([buffer], { type: mime })), bytes, mime };
}

export function discardCover(cover: StagedCover | null) {
  if (cover) URL.revokeObjectURL(cover.preview);
}

async function removeChunks(database: IDBDatabase, id: string): Promise<void> {
  const transaction = database.transaction([FILES, CHUNKS], "readwrite");
  transaction.objectStore(FILES).delete(id);
  const store = transaction.objectStore(CHUNKS);
  const range = IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
  const request = store.openCursor(range);
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    cursor.delete();
    cursor.continue();
  };
  await transactionDone(transaction);
}

async function putChunk(database: IDBDatabase, chunk: Chunk): Promise<void> {
  const transaction = database.transaction(CHUNKS, "readwrite");
  transaction.objectStore(CHUNKS).put(chunk);
  await transactionDone(transaction);
}

export async function keep(
  picked: Picked,
  id: string,
  _extension: string,
  cover: StagedCover | null,
  options: KeepOptions = {},
): Promise<{ uri: string; cover: string | null; coverDropped: boolean; size: number }> {
  const source = picked.file;
  if (!source) throw new Error("Le navigateur n’a pas fourni l’accès direct au fichier. Sélectionnez-le à nouveau.");
  const database = await openDatabase();
  const reader = source.stream().getReader();
  let chunks = 0;
  let copied = 0;
  options.onProgress?.({ copied, total: source.size });

  try {
    while (true) {
      if (options.signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      for (let offset = 0; offset < value.byteLength; offset += CHUNK_BYTES) {
        if (options.signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
        const part = value.subarray(offset, Math.min(offset + CHUNK_BYTES, value.byteLength));
        const buffer = new ArrayBuffer(part.byteLength);
        new Uint8Array(buffer).set(part);
        await putChunk(database, { id, index: chunks, value: new Blob([buffer]) });
        copied += part.byteLength;
        chunks += 1;
        options.onProgress?.({ copied, total: source.size });
      }
    }
    if (copied !== source.size) throw new Error("La copie du fichier est incomplète.");
    const metadata: StoredMetadata = {
      id,
      name: picked.name,
      size: source.size,
      mime: picked.mime ?? source.type,
      chunks,
    };
    if (options.signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
    const transaction = database.transaction(FILES, "readwrite");
    transaction.objectStore(FILES).put(metadata);
    await transactionDone(transaction);
    if (options.signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
    const savedCover = cover && cover.bytes.length <= MAX_COVER ? dataUri(cover.bytes, cover.mime) : null;
    return {
      uri: `idb:books/${id}`,
      cover: savedCover,
      coverDropped: !!cover && !savedCover,
      size: source.size,
    };
  } catch (error) {
    try {
      await removeChunks(database, id);
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "L’import a échoué et les fragments temporaires n’ont pas tous pu être nettoyés.");
    }
    throw error;
  } finally {
    reader.releaseLock();
    database.close();
  }
}

export async function hasStoredFile(path: string | null): Promise<boolean> {
  const id = path ? storedId(path) : null;
  if (!id) return false;
  const database = await openDatabase();
  try {
    const transaction = database.transaction([FILES, CHUNKS], "readonly");
    const request = transaction.objectStore(FILES).get(id);
    const metadata = await new Promise<StoredMetadata | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as StoredMetadata | undefined);
      request.onerror = () => reject(request.error ?? new Error("Impossible de vérifier le fichier dans le navigateur."));
    });
    if (!metadata || metadata.chunks < 1) return false;
    const chunkRequest = transaction.objectStore(CHUNKS).count(
      IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]),
    );
    const count = await new Promise<number>((resolve, reject) => {
      chunkRequest.onsuccess = () => resolve(chunkRequest.result);
      chunkRequest.onerror = () => reject(chunkRequest.error ?? new Error("Impossible de vérifier les fragments du fichier."));
    });
    await transactionDone(transaction);
    return count === metadata.chunks;
  } finally {
    database.close();
  }
}

export async function openStoredAudio(
  path: string | null,
  format: Format,
): Promise<{ uri: string; release: () => void }> {
  if (!isAudio(format)) {
    throw new Error("Le format de ce fichier n’est pas pris en charge par le lecteur audio.");
  }
  const id = path ? storedId(path) : null;
  if (!id) {
    throw new Error("Le fichier audio est introuvable dans le stockage du navigateur. Réimportez-le depuis la bibliothèque.");
  }

  const database = await openDatabase();
  let metadata: StoredMetadata | undefined;
  let chunks: Chunk[];
  try {
    const transaction = database.transaction([FILES, CHUNKS], "readonly");
    const metadataRequest = transaction.objectStore(FILES).get(id);
    const chunksRequest = transaction.objectStore(CHUNKS).getAll(
      IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]),
    );
    const [readMetadata, readChunks] = await Promise.all([
      new Promise<StoredMetadata | undefined>((resolve, reject) => {
        metadataRequest.onsuccess = () => resolve(metadataRequest.result as StoredMetadata | undefined);
        metadataRequest.onerror = () => reject(metadataRequest.error ?? new Error("Impossible de lire le fichier audio dans le navigateur."));
      }),
      new Promise<Chunk[]>((resolve, reject) => {
        chunksRequest.onsuccess = () => resolve(chunksRequest.result as Chunk[]);
        chunksRequest.onerror = () => reject(chunksRequest.error ?? new Error("Impossible de lire les fragments du fichier audio."));
      }),
      transactionDone(transaction),
    ] as const);
    metadata = readMetadata;
    chunks = readChunks;
  } finally {
    database.close();
  }

  if (!metadata || metadata.chunks < 1) {
    throw new Error("Le fichier audio est introuvable dans le stockage du navigateur. Réimportez-le depuis la bibliothèque.");
  }
  if (chunks.length !== metadata.chunks) {
    throw new Error("Le fichier audio est incomplet ou endommagé. Réimportez-le depuis la bibliothèque.");
  }
  const fallbackMime: Record<Extract<Format, "MP3" | "M4A" | "M4B" | "WAV" | "AAC">, string> = {
    MP3: "audio/mpeg",
    M4A: "audio/mp4",
    M4B: "audio/mp4",
    WAV: "audio/wav",
    AAC: "audio/aac",
  };
  const mime = metadata.mime.startsWith("audio/") ? metadata.mime : fallbackMime[format] ?? "application/octet-stream";
  const blob = new Blob(
    chunks.sort((a, b) => a.index - b.index).map((chunk) => chunk.value),
    { type: mime },
  );
  if (blob.size !== metadata.size) {
    throw new Error("Le fichier audio est incomplet ou endommagé. Réimportez-le depuis la bibliothèque.");
  }
  const uri = URL.createObjectURL(blob);
  return { uri, release: () => URL.revokeObjectURL(uri) };
}

export function resolveStored(path: string): string {
  return path;
}

export async function forget(paths: (string | null)[]): Promise<void> {
  const ids = paths.flatMap((path) => (path ? [storedId(path)].filter((id): id is string => !!id) : []));
  if (ids.length === 0) return;
  const database = await openDatabase();
  try {
    for (const id of ids) {
      const transaction = database.transaction(FILES, "readwrite");
      transaction.objectStore(FILES).delete(id);
      await transactionDone(transaction);
      await removeChunks(database, id);
    }
  } finally {
    database.close();
  }
}
