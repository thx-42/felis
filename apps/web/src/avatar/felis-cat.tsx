import type { AgentAppearance } from "@felis/shared";
import { felisAppearance } from "./cat.ts";
import { CatAvatar } from "./cat-avatar.tsx";

/** Felis itself, in its own blue: when it speaks of itself. */
export function FelisCat({
  size,
  mood,
}: {
  size: number;
  mood?: AgentAppearance["mood"] | undefined;
}) {
  return (
    <CatAvatar
      seed="felis"
      kind="agent"
      appearance={felisAppearance}
      size={size}
      mood={mood}
    />
  );
}
