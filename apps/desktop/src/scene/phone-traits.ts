import type { AgentAppearance } from "@felis/shared";

// What the cat's drawing takes from @felis/shared, for the phone's page only:
// the traits are written by hand here, and checking them would bring all of zod.
export const agentAppearanceSchema = {
  parse: (traits: AgentAppearance): AgentAppearance => traits,
};
export const catPalette: { hue: number }[] = [];
