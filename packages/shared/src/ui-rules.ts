import type { UiCard } from "./card.ts";

/** The ten rules of an interface an agent draws, in the order they are shown. */
export const uiRuleIds = [
  "question",
  "primary",
  "first",
  "narrow",
  "touch",
  "color",
  "few",
  "real",
  "chart",
  "trace",
] as const;
export type UiRuleId = (typeof uiRuleIds)[number];

/** What felis can measure in a card before showing it; the other rules are advice. */
export type UiProblem =
  | { rule: "primary"; kind: "several"; count: number }
  | { rule: "primary"; kind: "vague"; label: string }
  | { rule: "narrow"; count: number }
  | { rule: "few"; kind: "fields" | "buttons"; count: number }
  | { rule: "real"; label: string };

const maxFields = 6;
/** Three choices, and one way out. */
const maxButtons = 4;
/** More side by side does not fit in 280 px. */
const maxInRow = 4;

const fields = new Set<string>([
  "TextField",
  "CheckBox",
  "ChoicePicker",
  "Slider",
  "DateTimeInput",
]);

/** Labels that do not say what will happen, in the six languages. */
const vague = new Set([
  "ok",
  "okay",
  "submit",
  "confirm",
  "validate",
  "valider",
  "soumettre",
  "confirmer",
  "bestätigen",
  "absenden",
  "enviar",
  "confirmar",
  "validar",
  "aceptar",
  "送信",
  "確認",
  "确定",
  "确认",
  "提交",
]);

const emoji = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;

type Component = UiCard["components"][number];

/** The texts written in a component; those bound to the data are the human's. */
function textsOf(component: Component): string[] {
  const entries = [component.tabs, component.options].flatMap((list) =>
    Array.isArray(list) ? (list as unknown[]) : [],
  );
  const inside = entries.flatMap((entry) =>
    typeof entry === "object" && entry !== null ? Object.values(entry) : [],
  );
  return [component.text, component.label, ...inside].filter(
    (value) => typeof value === "string",
  );
}

/** The rules a card breaks, among those that can be measured. */
export function uiProblems(card: UiCard): UiProblem[] {
  const { components } = card;
  const problems: UiProblem[] = [];
  const buttons = components.filter((one) => one.component === "Button");
  const primary = buttons.filter((one) => one.variant === "primary");
  if (primary.length > 1)
    problems.push({ rule: "primary", kind: "several", count: primary.length });
  const labels = primary.flatMap((button) => {
    const child = components.find((one) => one.id === button.child);
    return child ? textsOf(child) : [];
  });
  const unclear = labels.find((label) =>
    vague.has(
      label
        .replace(/[*_.!]/g, "")
        .trim()
        .toLowerCase(),
    ),
  );
  if (unclear !== undefined)
    problems.push({ rule: "primary", kind: "vague", label: unclear });
  const widest = Math.max(
    0,
    ...components
      .filter((one) => one.component === "Row")
      .map((one) => (Array.isArray(one.children) ? one.children.length : 0)),
  );
  if (widest > maxInRow) problems.push({ rule: "narrow", count: widest });
  const asked = components.filter((one) => fields.has(one.component)).length;
  if (asked > maxFields)
    problems.push({ rule: "few", kind: "fields", count: asked });
  if (buttons.length > maxButtons)
    problems.push({ rule: "few", kind: "buttons", count: buttons.length });
  const decorated = [card.title ?? "", ...components.flatMap(textsOf)].find(
    (text) => emoji.test(text),
  );
  if (decorated !== undefined)
    problems.push({ rule: "real", label: decorated.slice(0, 80) });
  return problems;
}
