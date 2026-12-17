import type { AgentAppearance } from "@felis/shared";
import type { CatKind } from "./cat.ts";

export type Tab = "presets" | "coat" | "face" | "accessories";
export type StudioProps = {
  seed: string;
  kind: CatKind;
  appearance: AgentAppearance;
  onChange: (appearance: AgentAppearance) => void;
};
