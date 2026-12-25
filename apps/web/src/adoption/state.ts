import { providerPresetSchema, workspaceSchema, z } from "@felis/shared";
import { useCallback, useState } from "react";

/** The colours one may adopt a cat in; name and colour change later at will. */
export const hues = [275, 305, 20, 50, 90, 140, 200] as const;

const steps = [
  "name",
  "passkey",
  "link",
  "help",
  "who",
  "space",
  "end",
] as const;
export type Step = (typeof steps)[number];

/** How many of the five questions are behind at each step. */
export const answered: Record<Step, number> = {
  name: 0,
  passkey: 1,
  link: 2,
  help: 3,
  who: 4,
  space: 4,
  end: 5,
};

const lineSchema = z.object({ mine: z.boolean(), text: z.string() });
export type Line = z.infer<typeof lineSchema>;

const adoptionSchema = z.object({
  stage: z.enum(["cover", "choose", "talk"]),
  name: z.string(),
  hue: z.number(),
  step: z.enum(steps),
  lines: z.array(lineSchema),
  /** What the human chose to make it think with. */
  link: providerPresetSchema.exclude(["elevenlabs"]).optional(),
  /** The conversation with the agent, once adopted. */
  threadId: z.string().optional(),
  space: z.enum(["family", "team"]).optional(),
  /** The proposed space as the human renamed it: its name, its own rooms. */
  draft: z.object({ name: z.string(), rooms: z.array(z.string()) }).optional(),
  created: workspaceSchema.pick({ id: true, name: true }).optional(),
});
export type Adoption = z.infer<typeof adoptionSchema>;

const key = "felis:adoption";

export function readAdoption(store: Pick<Storage, "getItem">, name: string) {
  const fresh: Adoption = {
    stage: "cover",
    name,
    hue: hues[0],
    step: "name",
    lines: [],
  };
  const saved = store.getItem(key);
  if (saved === null) return fresh;
  try {
    const parsed = adoptionSchema.safeParse(JSON.parse(saved));
    return parsed.success ? parsed.data : fresh;
  } catch (failure) {
    if (failure instanceof SyntaxError) return fresh;
    throw failure;
  }
}

/** Kept for the tab: signing in elsewhere may reload the page meanwhile. */
export function useAdoption(defaultName: string) {
  const [state, setState] = useState(() =>
    readAdoption(sessionStorage, defaultName),
  );
  const change = useCallback((patch: Partial<Adoption>) => {
    setState((current) => {
      const next = { ...current, ...patch };
      sessionStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }, []);
  const forget = useCallback(() => sessionStorage.removeItem(key), []);
  return { state, change, forget };
}
