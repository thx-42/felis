import type { ChoicesCard } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** What the agent asks: said like the rest, its answers offered over the field. */
export function QuestionBlock({ card }: { card: ChoicesCard }) {
  const { t } = useTranslation("chat");
  return (
    <div className={cn("m-b m-ask", card.dismissed && "m-off")}>
      <span className="sr-only">{t("question.label")}</span>
      {card.question}
      {card.dismissed ? <small>{t("question.skipped")}</small> : null}
    </div>
  );
}
