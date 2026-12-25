export type CopyProgress = { copied: number; total: number };
type ByteReader = {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(reason?: unknown): Promise<void>;
  releaseLock(): void;
};
type ByteWriter = {
  write(value: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
  releaseLock(): void;
};
type ByteReadableStream = { getReader(): ByteReader };
type ByteWritableStream = { getWriter(): ByteWriter };

export function createAbortError(): Error {
  const error = new Error("Import annulé.");
  error.name = "AbortError";
  return error;
}

export async function copyStream(
  source: ByteReadableStream,
  destination: ByteWritableStream,
  total: number,
  signal?: AbortSignal,
  onProgress?: (progress: CopyProgress) => void,
): Promise<number> {
  const reader = source.getReader();
  const writer = destination.getWriter();
  let copied = 0;
  onProgress?.({ copied, total });
  try {
    while (true) {
      if (signal?.aborted) throw createAbortError();
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) throw new Error("Le flux du fichier ne contient pas de données lisibles.");
      if (signal?.aborted) throw createAbortError();
      await writer.write(value);
      copied += value.byteLength;
      onProgress?.({ copied, total });
    }
    await writer.close();
    return copied;
  } catch (error) {
    await Promise.allSettled([reader.cancel(error), writer.abort(error)]);
    throw error;
  } finally {
    reader.releaseLock();
    writer.releaseLock();
  }
}
