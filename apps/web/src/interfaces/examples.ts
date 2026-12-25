import type { UiCard } from "@felis/shared";
import {
  asCard,
  at,
  type Built,
  button,
  group,
  hotels,
  small,
  type T,
  text,
} from "./card-parts.ts";

export const exampleIds = [
  "compare",
  "form",
  "sliders",
  "table",
  "chart",
  "steps",
  "day",
  "vote",
] as const;
export type ExampleId = (typeof exampleIds)[number];

const names = hotels.map(({ name }) => ({ label: name, value: name }));

function compare(t: T): Built {
  return {
    title: t("compare.title"),
    data: { hotel: ["Graça"] },
    parts: [
      group("Column", "root", ["hotels", "hotel", "choose"]),
      group(
        "Column",
        "hotels",
        hotels.map(({ name }) => name),
      ),
      ...hotels.flatMap(({ name, price, walk }) => [
        { id: name, component: "Card", child: `${name}_in` } as const,
        group("Row", `${name}_in`, [`${name}_about`, `${name}_price`], {
          justify: "spaceBetween",
          align: "center",
        }),
        group("Column", `${name}_about`, [`${name}_name`, `${name}_more`]),
        text(`${name}_name`, `**${name}**`),
        text(`${name}_price`, `### ${price} €`),
        small(`${name}_more`, t("compare.walk", { count: walk })),
      ]),
      {
        id: "hotel",
        component: "ChoicePicker",
        label: t("compare.which"),
        options: names,
        value: at("/hotel"),
        variant: "mutuallyExclusive",
        displayStyle: "chips",
      },
      ...button("choose", t("compare.go")),
    ],
  };
}

function form(t: T): Built {
  const days = [t("form.saturday"), t("form.sunday")];
  return {
    title: t("form.title"),
    data: { day: [days[0]], time: "10:00", who: "" },
    parts: [
      group("Column", "root", ["day", "time", "who", "book"]),
      {
        id: "day",
        component: "ChoicePicker",
        label: t("form.day"),
        options: days.map((day) => ({ label: day, value: day })),
        value: at("/day"),
        variant: "mutuallyExclusive",
        displayStyle: "chips",
      },
      {
        id: "time",
        component: "DateTimeInput",
        label: t("form.time"),
        value: at("/time"),
        enableDate: false,
        enableTime: true,
      },
      {
        id: "who",
        component: "TextField",
        label: t("form.who"),
        placeholder: "Paul, Léa…",
        value: at("/who"),
      },
      ...button("book", t("form.go")),
    ],
  };
}

function sliders(t: T): Built {
  return {
    title: t("sliders.title"),
    data: { nights: 3, price: 110 },
    parts: [
      group("Column", "root", ["about", "nights", "price", "search"]),
      small("about", t("sliders.about")),
      {
        id: "nights",
        component: "Slider",
        label: t("sliders.nights"),
        min: 1,
        max: 7,
        value: at("/nights"),
      },
      {
        id: "price",
        component: "Slider",
        label: t("sliders.price"),
        min: 60,
        max: 200,
        value: at("/price"),
      },
      ...button("search", t("sliders.go")),
    ],
  };
}

function table(t: T): Built {
  const lines = [
    ["furniture", "3 900 €", "paid"],
    ["fitting", "1 480 €", "due"],
    ["plumbing", "186 €", "paid"],
    ["wiring", "914 €", "planned"],
  ] as const;
  return {
    title: t("table.title"),
    parts: [
      group("Column", "root", [...lines.map(([id]) => id), "line", "total"]),
      ...lines.flatMap(([id, amount, state]) => [
        group("Row", id, [`${id}_name`, `${id}_price`], {
          justify: "spaceBetween",
          align: "center",
        }),
        text(`${id}_name`, `**${t(`table.${id}`)}**\n\n${t(`table.${state}`)}`),
        text(`${id}_price`, amount),
      ]),
      { id: "line", component: "Divider" },
      text("total", `**${t("table.total", { amount: "6 480 €" })}**`),
    ],
  };
}

/** A2UI takes no hyphen in an id. */
const monthId = (date: string) => `m${date.replace("-", "_")}`;
const bills = [
  ["2026-10", 82],
  ["2026-11", 96],
  ["2026-12", 131],
  ["2027-01", 142],
  ["2027-02", 118],
  ["2027-03", 74],
] as const;

function chart(t: T, locale: string): Built {
  const month = new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  });
  return {
    title: t("chart.title"),
    parts: [
      group(
        "Column",
        "root",
        bills.map(([month]) => monthId(month)),
      ),
      ...bills
        .map(([date, amount]) => [monthId(date), date, amount] as const)
        .flatMap(([id, date, amount]) => [
          group("Row", id, [`${id}_m`, `${id}_bar`, `${id}_v`], {
            align: "center",
          }),
          {
            ...small(`${id}_m`, month.format(new Date(`${date}-01`))),
            weight: 2,
          },
          {
            ...text(`${id}_bar`, "■".repeat(Math.round(amount / 14))),
            weight: 6,
          },
          { ...text(`${id}_v`, `**${amount} €**`), weight: 2 },
        ]),
    ],
  };
}

function steps(t: T): Built {
  const list = [
    ["photo", "check"],
    ["proof", "check"],
    ["meeting", "event"],
    ["pickup", "home"],
  ] as const;
  return {
    title: t("steps.title"),
    parts: [
      group("Column", "root", [...list.map(([id]) => id), "answers"]),
      ...list.flatMap(([id, icon]) => [
        group("Row", id, [`${id}_icon`, `${id}_text`], { align: "center" }),
        { id: `${id}_icon`, component: "Icon", name: icon } as const,
        text(
          `${id}_text`,
          `**${t(`steps.${id}.name`)}**\n\n${t(`steps.${id}.text`)}`,
        ),
      ]),
      group("Row", "answers", ["other", "take"]),
      ...button("other", t("steps.other"), false),
      ...button("take", t("steps.go")),
    ],
  };
}

function day(t: T): Built {
  const hours = [
    [9, 17],
    [12, 21],
    [15, 23],
    [18, 21],
  ] as const;
  return {
    title: t("day.title"),
    parts: [
      group("Column", "root", ["now", "hours", "advice"]),
      text("now", "# 23°"),
      group(
        "Row",
        "hours",
        hours.map(([hour]) => `h${hour}`),
        { justify: "spaceBetween" },
      ),
      ...hours.map(([hour, degrees]) =>
        text(`h${hour}`, `${t("day.hour", { hour })}\n\n**${degrees}°**`),
      ),
      text("advice", t("day.advice")),
    ],
  };
}

function vote(t: T): Built {
  const dishes = [
    ["lasagna", 2],
    ["curry", 1],
    ["pancakes", 0],
  ] as const;
  return {
    title: t("vote.title"),
    data: { dish: ["lasagna"] },
    parts: [
      group("Column", "root", ["dish", "vote"]),
      {
        id: "dish",
        component: "ChoicePicker",
        label: t("vote.which"),
        options: dishes.map(([id, votes]) => ({
          value: id,
          label: `${t(`vote.${id}`)}, ${t("vote.votes", { count: votes })}`,
        })),
        value: at("/dish"),
        variant: "mutuallyExclusive",
        displayStyle: "checkbox",
      },
      ...button("vote", t("vote.go")),
    ],
  };
}

const builders: Record<ExampleId, (t: T, locale: string) => Built> = {
  compare,
  form,
  sliders,
  table,
  chart,
  steps,
  day,
  vote,
};

/** A real card, as an agent sends it. */
export const exampleCard = (id: ExampleId, t: T, locale: string): UiCard =>
  asCard(builders[id](t, locale));
