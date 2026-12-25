import type { AgentChangeView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { useAnswerChange } from "./queries.ts";

/** What chiefs did, newest first, each applied change with « Annuler ». */
export function ChangeHistory({
  workspaceId,
  changes,
}: {
  workspaceId: string;
  changes: readonly AgentChangeView[];
}) {
  const { t, i18n } = useTranslation("rooms");
  const answer = useAnswerChange(workspaceId);
  if (changes.length === 0) return null;
  return (
    <section>
      <h3 className="m-sub">{t("org.history")}</h3>
      <div className="m-box">
        {changes.map((change) => (
          <div key={change.id} className="m-row">
            <span className="m-tx">
              {t(`org.change.${change.kind}`, { name: change.name })}
              <p>
                {new Date(change.createdAt).toLocaleDateString(i18n.language, {
                  day: "numeric",
                  month: "long",
                })}
                , {t(`org.status.${change.status}`)}
              </p>
            </span>
            {change.status === "applied" ? (
              <button
                type="button"
                className="m-bt m-sm"
                onClick={() => answer.mutate({ id: change.id, answer: "undo" })}
              >
                {t("org.undo")}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {answer.error ? (
        <p role="alert" className="m-formerr">
          {errorText(answer.error)}
        </p>
      ) : null}
    </section>
  );
}
