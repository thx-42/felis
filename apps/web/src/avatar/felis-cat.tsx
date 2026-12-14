import { type AgentAppearance, agentAppearanceSchema } from "@felis/shared";
import { CatAvatar } from "./cat-avatar.tsx";

const appearance = agentAppearanceSchema.parse({ hue: 230, pattern: "solid" });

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
      appearance={appearance}
      size={size}
      mood={mood}
    />
  );
}
