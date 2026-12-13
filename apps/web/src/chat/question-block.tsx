import type { ChoicesCard } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** What the agent asks, set apart from what it says. */
export function QuestionBlock({ card }: { card: ChoicesCard }) {
  const { t } = useTranslation("chat");
  return (
    <div
      className={cn(
        "mt-2 flex w-fit max-w-full items-start gap-2.5 rounded-lg bg-surface px-3.5 py-2.5",
        card.dismissed && "t3",
      )}
    >
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-5 flex-none place-items-center rounded-full bg-hover text-xs font-semibold"
      >
        ?
      </span>
      <div className="min-w-0">
        <p className="t3 text-xs">
          {card.dismissed ? t("question.skipped") : t("question.label")}
        </p>
        <p className="text-md font-semibold">{card.question}</p>
      </div>
    </div>
  );
}
