import type { ContextPiece, ContextPieceKind } from "@felis/shared";

type Maybe = string | false | null | undefined;

/** The notes felis adds to the instructions, named for the devtools (D-276). */
export function contextPieces(
  notes: [ContextPieceKind, Maybe][],
): ContextPiece[] {
  return notes.flatMap(([kind, text]) => (text ? [{ kind, text }] : []));
}
