import type { PersonCardDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";

/** What disagrees on the card, from files and facts: two phones, two addresses… */
export function CardNoticed({ card }: { card: PersonCardDetail }) {
  const { t } = useTranslation("people");
  const { t: rooms } = useTranslation("rooms");
  const conflicts = card.conflicts ?? [];
  if (conflicts.length === 0) return null;
  return (
    <div className="m-pan">
      <h3>{rooms("library.links.noticed")}</h3>
      {conflicts.map((conflict) => (
        <div key={`${conflict.key}:${conflict.field}`} className="mt-[5px]">
          <p>
            {conflict.field === "other"
              ? t("card.conflictOther", {
                  name: card.name,
                  key: conflict.key,
                })
              : rooms(`library.links.conflict.${conflict.field}`, {
                  name: card.name,
                })}
          </p>
          {conflict.values.map((value) => (
            <p key={`${value.value}:${value.source}`} className="m-note">
              {value.value} · {value.source}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
