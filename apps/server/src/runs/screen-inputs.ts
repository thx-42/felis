import type { Locale, ScreenToolName } from "@felis/shared";
import { z } from "zod";
import { translate } from "../i18n/i18n.ts";
import type { AgentAction } from "../permissions/authorize.ts";

const coordinate = z.number().int().min(0).max(10_000);
const point = { x: coordinate, y: coordinate };
const steps = z.number().int().min(-50).max(50);

/** A key as xdotool names it: no space, so it never reads as a second one. */
const keyName = z
  .string()
  .max(20)
  .regex(/^[A-Za-z0-9_]+$/);

/** What each screen tool takes, without the words meant for the model. */
export const screenSchemas = {
  screen_open: z.object({
    command: z.string().min(1).max(5000),
    terminal: z.boolean().optional(),
  }),
  screen_screenshot: z.object({}),
  screen_click: z.object({
    ...point,
    button: z.enum(["left", "middle", "right"]).optional(),
    double: z.boolean().optional(),
  }),
  screen_move: z.object(point),
  screen_drag: z.object({ ...point, toX: coordinate, toY: coordinate }),
  screen_scroll: z.object({
    ...point,
    dy: steps.optional(),
    dx: steps.optional(),
  }),
  screen_type: z.object({ text: z.string().min(1).max(3000) }),
  screen_key: z.object({ keys: z.array(keyName).min(1).max(5) }),
} satisfies Record<ScreenToolName, z.ZodType>;

export function screenInputs(locale: Locale) {
  const said = (schema: z.ZodType, key: "keys" | "terminal" | "scroll") =>
    schema.describe(translate(locale, `runs:screen.inputs.${key}`));
  return {
    ...screenSchemas,
    screen_open: screenSchemas.screen_open.extend({
      terminal: said(z.boolean().optional(), "terminal"),
    }),
    screen_scroll: screenSchemas.screen_scroll.extend({
      dy: said(steps.optional(), "scroll"),
    }),
    screen_key: screenSchemas.screen_key.extend({
      keys: said(screenSchemas.screen_key.shape.keys, "keys"),
    }),
  } satisfies Record<ScreenToolName, z.ZodType>;
}

export function screenDescriptions(
  locale: Locale,
): Record<ScreenToolName, string> {
  return {
    screen_open: translate(locale, "runs:screen.tools.open"),
    screen_screenshot: translate(locale, "runs:screen.tools.screenshot"),
    screen_click: translate(locale, "runs:screen.tools.click"),
    screen_move: translate(locale, "runs:screen.tools.move"),
    screen_drag: translate(locale, "runs:screen.tools.drag"),
    screen_scroll: translate(locale, "runs:screen.tools.scroll"),
    screen_type: translate(locale, "runs:screen.tools.type"),
    screen_key: translate(locale, "runs:screen.tools.key"),
  };
}

/** Looking changes nothing; everything else acts on the computer. */
export const screenActions: Record<ScreenToolName, AgentAction> = {
  screen_open: "computer.exec",
  screen_screenshot: "computer.read",
  screen_click: "computer.exec",
  screen_move: "computer.exec",
  screen_drag: "computer.exec",
  screen_scroll: "computer.exec",
  screen_type: "computer.exec",
  screen_key: "computer.exec",
};

/** The line shown in the conversation: whoever approves reads all of it. */
export function screenSummary(name: ScreenToolName, input: unknown): string {
  const data: {
    command?: string;
    text?: string;
    keys?: string[];
    x?: number;
    y?: number;
    toX?: number;
    toY?: number;
  } = screenSchemas[name].parse(input);
  if (data.command !== undefined) return data.command;
  if (data.text !== undefined) return data.text;
  if (data.keys !== undefined) return data.keys.join("+");
  if (data.x === undefined) return name;
  const to = data.toX === undefined ? "" : ` → ${data.toX},${data.toY}`;
  return `${data.x},${data.y}${to}`;
}
