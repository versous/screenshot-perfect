import type { Format } from "../catalog";
import { readCbz, readEpub, type Found } from "./archive";
import { guessFromName, suggestCategory } from "./rules";

export type Inspection = {
  title: string;
  author: string | null;
  category: string | null;
  description: string | null;
  cover?: Found["cover"];
};

const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const starts = (bytes: Uint8Array, value: string) => text(bytes.subarray(0, value.length)) === value;

export function validateFileHeader(format: Format, header: Uint8Array) {
  const valid =
    format === "EPUB" || format === "CBZ"
      ? header[0] === 0x50 && header[1] === 0x4b
      : format === "PDF"
        ? text(header).includes("%PDF-")
        : format === "MP3"
          ? starts(header, "ID3") || (header[0] === 0xff && (header[1] & 0xe0) === 0xe0)
          : format === "WAV"
            ? starts(header, "RIFF") && text(header.subarray(8, 12)) === "WAVE"
            : format === "AAC"
              ? header[0] === 0xff && (header[1] & 0xf6) === 0xf0
              : ["M4A", "M4B"].includes(format)
                ? text(header.subarray(4, 8)) === "ftyp"
                : false;
  if (!valid) throw new Error(`Le contenu du fichier ne correspond pas au format ${format}.`);
}

export function inspectMetadata(name: string, format: Format, bytes?: Uint8Array): Inspection {
  const fallback = guessFromName(name);
  let found: Found = {};
  if (bytes && format === "EPUB") found = readEpub(bytes);
  if (bytes && format === "CBZ") found = readCbz(bytes);
  return {
    title: found.title ?? fallback.title,
    author: found.author ?? fallback.author,
    category: suggestCategory(format, found.subject, "BD", "Livre audio"),
    description: found.description ?? null,
    cover: found.cover,
  };
}
