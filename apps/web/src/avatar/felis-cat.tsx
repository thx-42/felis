import type { AgentAppearance } from "@felis/shared";
import { felisAppearance } from "./cat.ts";
import { CatAvatar } from "./cat-avatar.tsx";

/** The classic black cat used by the app and launcher. */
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
      kind="human"
      appearance={felisAppearance}
      size={size}
      mood={mood}
    />
  );
}
