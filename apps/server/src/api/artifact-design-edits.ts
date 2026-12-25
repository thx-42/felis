import {
  type ArtifactSummary,
  canvasSchema,
  type DesignToken,
  type Tweak,
} from "@felis/shared";
import { z } from "zod";
import { readFile } from "../artifacts/artifact-store.ts";
import { type Layer, layersOf } from "../artifacts/design-structure.ts";
import {
  putToken,
  readTokens,
  setToken,
  tweakValues,
} from "../artifacts/design-tokens.ts";
import { publishVersion } from "../artifacts/publish.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";

const tweakNameSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);

/** `{ version, token: { name, value } }`: one variable of tokens.css (D-135). */
export const tokenChangeSchema = z.strictObject({
  version: z.number().int().positive(),
  token: z.strictObject({
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^--[\w-]+$/),
    value: z.string().max(200),
  }),
});

/** `{ version, tweak: { name, value } }`: one setting of canvas.json (D-135). */
export const tweakChangeSchema = z.strictObject({
  version: z.number().int().positive(),
  tweak: z.strictObject({
    name: tweakNameSchema,
    value: z.string().max(80),
  }),
});

export type DesignChange =
  | z.infer<typeof tokenChangeSchema>
  | z.infer<typeof tweakChangeSchema>;

const forbidden = /[\r\n;{}<>]/;
const cssColor =
  /^(#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\([^()]*\))$/i;

function refusedValue(): never {
  throw new AppError("ARTIFACT_BAD_VALUE", "artifacts:errors.badValue");
}

/** The CSS text a tweak writes for the value the human gave. */
function tweakText(tweak: Tweak, raw: string): string {
  switch (tweak.type) {
    case "range": {
      const text = raw.trim();
      const number = Number(text);
      if (
        text === "" ||
        !Number.isFinite(number) ||
        number < tweak.min ||
        number > tweak.max
      ) {
        refusedValue();
      }
      return `${number}${tweak.unit ?? ""}`;
    }
    case "enum":
      if (!tweak.options.some((option) => option.value === raw)) {
        refusedValue();
      }
      return raw;
    case "toggle":
      if (raw === "on") return tweak.on;
      if (raw === "off") return tweak.off;
      return refusedValue();
    case "color": {
      const clean = raw.trim();
      if (forbidden.test(clean) || !cssColor.test(clean)) refusedValue();
      return clean;
    }
  }
}

function stored(db: Database, found: ArtifactSummary, path: string): string {
  const content = readFile(db, found.id, found.version, path);
  if (content === undefined) {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return content;
}

function tweakOf(db: Database, found: ArtifactSummary, name: string): Tweak {
  const canvas = canvasSchema.parse(
    JSON.parse(stored(db, found, "canvas.json")),
  );
  const tweak = canvas.tweaks?.find((entry) => entry.name === name);
  if (!tweak) {
    throw new AppError("ARTIFACT_NO_TWEAK", "artifacts:errors.noTweak", {
      params: { name },
    });
  }
  return tweak;
}

/** Applies a token or tweak change, then publishes it as a version. */
export function applyDesignEdit(
  db: Database,
  found: ArtifactSummary,
  authorMemberId: string,
  change: DesignChange,
): { artifact: ArtifactSummary; tokens: DesignToken[] } {
  const css = stored(db, found, "tokens.css");
  let content: string;
  if ("token" in change) {
    const known = readTokens(css).some(
      (token) => token.name === change.token.name,
    );
    content = known
      ? setToken(css, change.token.name, change.token.value)
      : putToken(css, change.token.name, change.token.value);
  } else {
    const tweak = tweakOf(db, found, change.tweak.name);
    content = putToken(css, tweak.var, tweakText(tweak, change.tweak.value));
  }
  const artifact = publishVersion(db, found.id, {
    baseVersion: change.version,
    authorMemberId,
    files: [{ path: "tokens.css", content }],
  });
  return { artifact, tokens: readTokens(content) };
}

/** Each board's elements as layers, by the board's file. */
function boardLayers(
  db: Database,
  found: ArtifactSummary,
  boards: readonly { file: string }[],
): Record<string, Layer[]> {
  return Object.fromEntries(
    boards.map((board) => [
      board.file,
      layersOf(stored(db, found, board.file)),
    ]),
  );
}

/** What the panel reads of a design: its layers, tokens, settings and their values. */
export function designState(
  db: Database,
  found: ArtifactSummary,
): {
  layers: Record<string, Layer[]>;
  tokens: DesignToken[];
  tweaks: Tweak[];
  values: Record<string, string>;
} {
  const canvas = canvasSchema.parse(
    JSON.parse(stored(db, found, "canvas.json")),
  );
  const layers = boardLayers(db, found, canvas.boards);
  const css = readFile(db, found.id, found.version, "tokens.css");
  if (css === undefined) return { layers, tokens: [], tweaks: [], values: {} };
  const tweaks = canvas.tweaks ?? [];
  return {
    layers,
    tokens: readTokens(css),
    tweaks,
    values: tweakValues(css, tweaks),
  };
}
