import type { UiCard } from "@felis/shared";
import type { TFunction } from "i18next";

export type Component = UiCard["components"][number];
export type T = TFunction<"interfaces">;
export type Built = {
  title?: string;
  parts: Component[];
  data?: Record<string, unknown>;
};

export const text = (id: string, value: string): Component => ({
  id,
  component: "Text",
  text: value,
});
export const small = (id: string, value: string): Component => ({
  ...text(id, value),
  variant: "caption",
});
export const group = (
  component: "Row" | "Column",
  id: string,
  children: string[],
  more: Record<string, unknown> = {},
): Component => ({ id, component, children, ...more });
export const button = (
  id: string,
  label: string,
  primary = true,
): Component[] => [
  {
    id,
    component: "Button",
    child: `${id}_label`,
    ...(primary && { variant: "primary" }),
    action: { event: { name: id } },
  },
  text(`${id}_label`, label),
];
export const at = (path: string) => ({ "@path": path });

export const hotels = [
  { name: "Graça", price: 84, walk: 3, note: "4,6" },
  { name: "Alfama", price: 112, walk: 6, note: "4,8" },
  { name: "Estrela", price: 71, walk: 11, note: "4,2" },
];
export const asCard = ({ title, parts, data = {} }: Built): UiCard => ({
  kind: "ui",
  title,
  components: parts,
  data,
});
