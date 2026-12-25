import * as Picker from "expo-document-picker";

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

export async function pickFile(imagesOnly = false): Promise<Picked | null> {
  const result = await Picker.getDocumentAsync({
    type: imagesOnly ? "image/*" : "*/*",
    copyToCacheDirectory: false,
    multiple: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset
    ? { name: asset.name, size: asset.size ?? asset.file?.size, mime: asset.mimeType, uri: asset.uri, file: asset.file }
    : null;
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
