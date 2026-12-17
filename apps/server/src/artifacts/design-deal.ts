import { randomInt } from "node:crypto";
import type { Locale } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";

/**
 * A starting set dealt to each new design (D-274): left free, a model always
 * lands on its own average taste, so the server picks the type, the colours
 * and one composition move, and the agent builds from them.
 */
export interface DesignSet {
  display: string;
  text: string;
  ground: string;
  ink: string;
  main: string;
  support: string;
  accent: string;
  move: DesignMove;
}

export const designMoves = [
  "giantType",
  "splitScreen",
  "ledger",
  "poster",
  "stack",
  "margin",
] as const;
export type DesignMove = (typeof designMoves)[number];

const set = (
  display: string,
  text: string,
  [ground, ink, main, support, accent]: [
    string,
    string,
    string,
    string,
    string,
  ],
  move: DesignMove,
): DesignSet => ({ display, text, ground, ink, main, support, accent, move });

export const designSets: readonly DesignSet[] = [
  set(
    "Syne 800",
    "Work Sans",
    ["#f2f0e9", "#141414", "#1f5c46", "#c9d6cf", "#ff4d2e"],
    "giantType",
  ),
  set(
    "Fraunces 300",
    "Karla",
    ["#0f1412", "#ecefe9", "#b8e04a", "#2b332f", "#f2f2f2"],
    "margin",
  ),
  set(
    "Space Grotesk 700",
    "Source Serif 4",
    ["#ffffff", "#0d0d0d", "#0047ff", "#e6ecff", "#ffd400"],
    "ledger",
  ),
  set(
    "Big Shoulders Display 800",
    "Libre Franklin",
    ["#e8ecef", "#101418", "#d7263d", "#9aa5ad", "#101418"],
    "poster",
  ),
  set(
    "Instrument Serif 400",
    "Instrument Sans",
    ["#f7f4ef", "#1c1a17", "#2f4b3a", "#d8cfc0", "#e94f87"],
    "splitScreen",
  ),
  set(
    "Unbounded 600",
    "DM Sans",
    ["#101010", "#f4f4f0", "#ff7ab6", "#2a2a2a", "#4ef0c8"],
    "stack",
  ),
  set(
    "Bodoni Moda 500",
    "Figtree",
    ["#f1f4f8", "#111a24", "#e8452c", "#c7d2de", "#111a24"],
    "margin",
  ),
  set(
    "Anton 400",
    "Barlow",
    ["#fdfdf8", "#161616", "#00875a", "#f0e6a8", "#161616"],
    "poster",
  ),
  set(
    "Familjen Grotesk 700",
    "Literata",
    ["#e9efe4", "#17201a", "#3a5bd9", "#c6d3bd", "#ff6a3d"],
    "ledger",
  ),
  set(
    "Gloock 400",
    "Hanken Grotesk",
    ["#1b1d22", "#f0ece4", "#e3c565", "#33363d", "#7fb7ff"],
    "splitScreen",
  ),
  set(
    "Archivo Black 400",
    "Archivo",
    ["#ffe9e0", "#1a1110", "#1a1110", "#ffc3ad", "#2e7dff"],
    "giantType",
  ),
  set(
    "Cormorant 600",
    "Manrope",
    ["#f4f6f2", "#14201c", "#0e6e6e", "#cfe0da", "#f2a900"],
    "stack",
  ),
];

/** Deals one set; `pick` is the random index, injectable for tests. */
export function dealDesign(
  pick: (size: number) => number = randomInt,
): DesignSet {
  const dealt = designSets[pick(designSets.length) % designSets.length];
  if (dealt === undefined) throw new Error("design sets are empty");
  return dealt;
}

/** The dealt set, written for the agent in the workspace language. */
export function dealText(locale: Locale, dealt: DesignSet): string {
  return translate(locale, "artifacts:model.designDeal", {
    display: dealt.display,
    text: dealt.text,
    ground: dealt.ground,
    ink: dealt.ink,
    main: dealt.main,
    support: dealt.support,
    accent: dealt.accent,
    move: translate(locale, `artifacts:model.designMoves.${dealt.move}`),
  });
}
