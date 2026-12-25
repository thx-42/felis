import { readFile } from "node:fs/promises";
import { uploadPath, type uploadRows } from "../chat/uploads.ts";
import { extractText, readableMediaType } from "../documents/extract.ts";
import { isDamaged } from "../documents/intake.ts";

type Sent = ReturnType<typeof uploadRows>[number];

/** Beyond this, a file's text is cut before the agent reads it. */
export const textMax = 100_000;
/** Characters kept in memory, over every conversation. */
const keptMax = 10_000_000;
/** What an entry costs besides its text. */
const entryCost = 100;
/** A sent file never changes, and every turn reads the whole thread again. */
const texts = new Map<string, string>();
let keptSize = 0;

function keep(id: string, text: string): void {
  if (texts.has(id)) return;
  texts.set(id, text);
  keptSize += text.length + entryCost;
  for (const [oldest, old] of texts) {
    if (keptSize <= keptMax) return;
    texts.delete(oldest);
    keptSize -= old.length + entryCost;
  }
}

/**
 * A PDF or Word file's text, so the agent can tell what it is (D-359); null
 * when there is none. A damaged file is one the agent cannot read: it must not
 * stop its answers in that conversation.
 */
export async function sentDocumentText(
  dataDir: string,
  row: Sent,
): Promise<string | null> {
  if (!readableMediaType(row.mediaType, row.name)) return null;
  const known = texts.get(row.id);
  if (known !== undefined) return known || null;
  const bytes = new Uint8Array(await readFile(uploadPath(dataDir, row)));
  let text: string;
  try {
    const extracted = await extractText({
      bytes,
      mediaType: row.mediaType,
      name: row.name,
      enoughChars: textMax,
    });
    text = extracted?.text.trim() ? extracted.text.slice(0, textMax) : "";
  } catch (error) {
    if (!isDamaged(error)) throw error;
    text = "";
  }
  keep(row.id, text);
  return text || null;
}
