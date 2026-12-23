import { i18n } from "../i18n/i18n.ts";

export type CopyResult = { ok: true } | { ok: false; error: string };

/**
 * Writes text to the clipboard, or says why it could not: a browser may
 * refuse the write, and a page on plain http has no clipboard at all.
 */
export async function copyText(value: string): Promise<CopyResult> {
  try {
    const clipboard =
      typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (clipboard?.writeText === undefined) {
      return { ok: false, error: i18n.t("common:errors.clipboard") };
    }
    await clipboard.writeText(value);
    return { ok: true };
  } catch {
    return { ok: false, error: i18n.t("common:errors.clipboard") };
  }
}
