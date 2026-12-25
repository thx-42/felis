import type { ListedArtifact } from "@felis/shared";

/** The gallery's filter chips. */
export const galleryFilters = ["all", "apps", "designs", "documents"] as const;
export type GalleryFilter = (typeof galleryFilters)[number];

/** Whether a creation shows under the chosen filter. */
export function matchesFilter(
  filter: GalleryFilter,
  { kind, document }: Pick<ListedArtifact, "kind" | "document">,
): boolean {
  if (filter === "all") return true;
  if (filter === "apps") return kind === "app";
  return kind === "design" && document === (filter === "documents");
}
