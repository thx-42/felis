import type { UiCard } from "@felis/shared";
import {
  asCard,
  type Built,
  button,
  group,
  hotels,
  type T,
  text,
} from "./card-parts.ts";

/** The same hotels, as a model left alone draws them. */
function careless(t: T): Built {
  const rows = [
    ["name", "price", "distance", "note", "cancel", "action"].map((key) =>
      t(`careless.${key as "name"}`),
    ),
    ...hotels.map(({ name, price, walk, note }) => [
      name,
      `${price}.00 €`,
      `${walk} min`,
      `⭐ ${note}`,
      "✅",
      "",
    ]),
  ];
  const cell = (row: number, column: number) => `c${row}_${column}`;
  return {
    title: t("careless.title"),
    parts: [
      group("Column", "root", [
        ...rows.map((_, row) => `r${row}`),
        "ok",
        "cancel",
        "more",
      ]),
      ...rows.flatMap((cells, row) => [
        group(
          "Row",
          `r${row}`,
          cells.map((_, column) => cell(row, column)),
        ),
        ...cells.flatMap((value, column) =>
          row > 0 && column === cells.length - 1
            ? button(cell(row, column), t("careless.book"))
            : [text(cell(row, column), value)],
        ),
      ]),
      ...button("ok", t("careless.ok")),
      ...button("cancel", t("careless.undo"), false),
      ...button("more", t("careless.more"), false),
    ],
  };
}

export const carelessCard = (t: T): UiCard => asCard(careless(t));
