import type { Highlight } from "@felis/shared";
import { currentLocale } from "../i18n/i18n.ts";
import { LineIcon } from "../ui/line-icon.tsx";

const icons: Record<Highlight["icon"], string> = {
  agents:
    "M5 10V4.5l3.5 3h7L19 4.5V10M5 10a7 7 0 0 0 14 0M9.5 12.5h.01M14.5 12.5h.01",
  apps: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  chat: "M4 5h16v11H10l-4 4v-4H4z",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  goal: "M6 21V4M6 5h11l-2.5 4L17 13H6",
  mac: "M4 5h16v11H4zM2 20h20",
  safe: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  star: "M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z",
};

/** What a version brings, one line each, in the reader's language. */
export function Highlights({ items }: { items: readonly Highlight[] }) {
  const locale = currentLocale();
  return (
    <ul className="flex flex-col gap-[11px]">
      {items.map(({ icon, text }) => {
        const line = text[locale] ?? text.en ?? "";
        return (
          <li key={line} className="flex items-start gap-[11px] text-sm">
            <LineIcon
              d={icons[icon]}
              className="mt-0.5 size-4 flex-none text-accent"
            />
            <span>{line}</span>
          </li>
        );
      })}
    </ul>
  );
}
