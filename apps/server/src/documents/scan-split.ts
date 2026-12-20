/** One document found in a scanned batch, its pages counted from 1. */
export type ScanPart = { from: number; to: number; text: string };

const MIN_PAGE_CHARS = 20;
/** "Page 1/3", "page 1 of 2", "Seite 1 von 4", "1/3 ページ", "第1页"… */
const pageOf =
  /(?:\b(?:page|seite|página|pagina|pág\.?|p\.)\s*(\d+)\s*(?:\/|sur|of|von|de|di)\s*\d+|(?:^|\s)(\d+)\s*\/\s*\d+\s*(?:ページ|页|頁)|第\s*(\d+)\s*[页頁])/iu;

function pageNumber(text: string): number | undefined {
  const found = pageOf.exec(text);
  const value = found?.[1] ?? found?.[2] ?? found?.[3];
  return value === undefined ? undefined : Number(value);
}

/**
 * Cuts a scanned batch into its documents, without any model: a blank page
 * is a separator sheet, and a page numbered 1 ("Page 1/3") starts a new
 * document. Any other page goes on with the one before. A batch with nothing
 * to cut on stays whole.
 */
export function splitScan(pages: string[]): ScanPart[] {
  const parts: ScanPart[] = [];
  let current: ScanPart | undefined;
  for (const [index, text] of pages.entries()) {
    const page = index + 1;
    if (text.replace(/\s/gu, "").length < MIN_PAGE_CHARS) {
      current = undefined;
      continue;
    }
    if (!current || pageNumber(text) === 1) {
      current = { from: page, to: page, text };
      parts.push(current);
      continue;
    }
    current.to = page;
    current.text = `${current.text}\n\n${text}`;
  }
  return parts;
}
