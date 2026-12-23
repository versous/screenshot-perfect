// Reads what an EPUB or a CBZ says about itself. Pure (bytes in, data out), so it can be tested with `bun test`.
import { strFromU8, unzipSync } from "fflate";

export type Found = {
  title?: string;
  author?: string;
  description?: string;
  subject?: string;
  cover?: { bytes: Uint8Array; mime: string };
};

const IMAGE = /\.(jpe?g|png|webp|gif)$/i;
const mimeOf = (path: string) => (/\.png$/i.test(path) ? "image/png" : /\.webp$/i.test(path) ? "image/webp" : /\.gif$/i.test(path) ? "image/gif" : "image/jpeg");

function entities(text: string): string {
  // Descriptions often hold escaped HTML: decode first, then drop the markup.
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(xml: string, name: string): string | undefined {
  const match = new RegExp(`<dc:${name}[^>]*>([\\s\\S]*?)</dc:${name}>`, "i").exec(xml);
  const value = match ? entities(match[1]) : "";
  return value || undefined;
}

const attr = (element: string, name: string) => new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(element)?.[1];

function resolve(base: string, href: string): string {
  const out = base.split("/").slice(0, -1);
  for (const part of decodeURIComponent(href).split("/")) {
    if (part === "..") out.pop();
    else if (part !== ".") out.push(part);
  }
  return out.join("/");
}

/** Title, author, description, subject and cover of an EPUB. Throws when the file is not a readable EPUB. */
export function readEpub(bytes: Uint8Array): Found {
  const container = unzipSync(bytes, { filter: (f) => f.name === "META-INF/container.xml" })["META-INF/container.xml"];
  if (!container) throw new Error("not an epub");
  const opfPath = /full-path\s*=\s*["']([^"']+)["']/i.exec(strFromU8(container))?.[1];
  if (!opfPath) throw new Error("no package document");
  const opfBytes = unzipSync(bytes, { filter: (f) => f.name === opfPath })[opfPath];
  if (!opfBytes) throw new Error("no package document");
  const opf = strFromU8(opfBytes);

  const found: Found = {
    title: tag(opf, "title"),
    author: tag(opf, "creator"),
    description: tag(opf, "description"),
    subject: tag(opf, "subject"),
  };

  const items = opf.match(/<item\b[^>]*>/gi) ?? [];
  const coverId = attr(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/i.exec(opf)?.[0] ?? "", "content");
  const item =
    items.find((i) => /properties\s*=\s*["'][^"']*cover-image/i.test(i)) ??
    (coverId ? items.find((i) => attr(i, "id") === coverId) : undefined) ??
    items.find((i) => /image\//i.test(attr(i, "media-type") ?? "") && /cover/i.test(attr(i, "href") ?? ""));
  const href = item ? attr(item, "href") : undefined;
  if (href && IMAGE.test(href)) {
    const path = resolve(opfPath, href);
    const image = unzipSync(bytes, { filter: (f) => f.name === path })[path];
    if (image?.length) found.cover = { bytes: image, mime: mimeOf(path) };
  }
  return found;
}

/** The first page of a CBZ, as its cover, and its page count. Throws when the archive holds no readable image. */
export function readCbz(bytes: Uint8Array): Found & { pages: number } {
  const names: string[] = [];
  unzipSync(bytes, {
    filter: (f) => {
      if (IMAGE.test(f.name) && !f.name.startsWith("__MACOSX")) names.push(f.name);
      return false;
    },
  });
  if (names.length === 0) throw new Error("no pages");
  names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const first = names[0];
  const image = unzipSync(bytes, { filter: (f) => f.name === first })[first];
  return { pages: names.length, cover: image?.length ? { bytes: image, mime: mimeOf(first) } : undefined };
}
