import { oneLine } from "@felis/shared";

/** The name a saved trace gets: its conversation's title, made plain. */
export function exportFileName(title: string, format: "txt" | "json"): string {
  const slug = oneLine(title)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `felis-devtools-${slug || "conversation"}.${format}`;
}
