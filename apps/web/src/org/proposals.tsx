import type { AgentChangeView, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { MemberFace } from "./agent-face.tsx";
import { useAnswerChange } from "./queries.ts";

/** What the agent says now, and what it would say once the change is accepted. */
function ChangeDetail({ change }: { change: AgentChangeView }) {
  const { t } = useTranslation("rooms");
  if (change.before === null || change.after === null) return null;
  const rows = [
    ["org.changeFrom", change.before],
    ["org.changeTo", change.after],
  ] as const;
  return (
    <div className="max-h-48 overflow-y-auto">
      {rows.map(([label, text]) => (
        <p key={label} className="whitespace-pre-wrap">
          <small className="m-lb block">{t(label)}</small>
          <b>{text.name}</b>
          {text.description ? `, ${text.description}` : ""}
          {"\n"}
          {text.body}
        </p>
      ))}
    </div>
  );
}

/** An agent a chief would like in its group: nobody comes without a yes. */
export function Proposal({
  workspaceId,
  change,
  chief,
}: {
  workspaceId: string;
  change: AgentChangeView;
  chief: SidebarMember | undefined;
}) {
  const { t } = useTranslation("rooms");
  const answer = useAnswerChange(workspaceId);
  const [busy, setBusy] = useState(false);
  const reply = (value: "accept" | "decline") => {
    setBusy(true);
    answer.mutate(
      { id: change.id, answer: value },
      { onSettled: () => setBusy(false) },
    );
  };
  return (
    <div className="m-pan">
      <div className="m-flx">
        {chief ? <MemberFace member={chief} size={36} /> : null}
        <span className="m-gr">
          {t(`team.proposes.${change.kind}`, {
            chief: chief?.displayName ?? "",
            name: change.name,
          })}
          {change.personal ? <p>{t("org.personalNote")}</p> : null}
        </span>
        <button
          type="button"
          className="m-bt m-sm"
          disabled={busy}
          onClick={() => reply("decline")}
        >
          {t("org.decline")}
        </button>
        <button
          type="button"
          className="m-bt m-go m-sm"
          disabled={busy}
          onClick={() => reply("accept")}
        >
          {t("org.accept")}
        </button>
      </div>
      <ChangeDetail change={change} />
      {answer.error ? (
        <p role="alert" className="m-formerr">
          {errorText(answer.error)}
        </p>
      ) : null}
    </div>
  );
}
