import type { ArtifactKind } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { agentsOf } from "../artifacts/create-artifact.tsx";
import { useAskForArtifact } from "../artifacts/use-create-artifact.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { errorText } from "../settings/errors.ts";
import { MenuSelect } from "../ui/menu-select.tsx";
import { DraftBox } from "./draft-box.tsx";

/** A design or a mini-app, asked for from the code space: made on its own page. */
export function ArtifactAsk({
  workspaceId,
  kind,
  text,
  onText,
  onSent,
}: {
  workspaceId: string;
  kind: ArtifactKind;
  text: string;
  onText: (text: string) => void;
  onSent: () => void;
}) {
  const { t } = useTranslation("projects");
  const members = useSidebar(workspaceId).data?.members;
  const agents = agentsOf(members ?? []);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const agent = agents.find((one) => one.agentId === chosen) ?? agents[0];
  const ask = useAskForArtifact(workspaceId);
  const canSend = agent !== undefined && text.trim() !== "" && !ask.isPending;
  return (
    <>
      <DraftBox
        text={text}
        onText={onText}
        onSend={() => {
          if (!canSend) return;
          ask.mutate(
            { agentId: agent.agentId, kind, text: text.trim() },
            { onSuccess: onSent },
          );
        }}
        canSend={canSend}
        sendLabel={t("code.draft.send")}
        examples={[t(`code.home.example.${kind}`)]}
      >
        {agent === undefined ? null : (
          <MenuSelect
            label={t("code.agentLabel")}
            value={agent.agentId}
            onChange={setChosen}
            options={agents.map((member) => ({
              id: member.agentId,
              label: member.displayName,
              icon: <MemberAvatar member={member} size={20} />,
            }))}
          />
        )}
      </DraftBox>
      {members !== undefined && agents.length === 0 ? (
        <p role="note" className="t3 text-sm">
          {t("settings.noAgents")}
        </p>
      ) : null}
      {ask.isError ? (
        <p role="alert" className="text-danger text-sm">
          {errorText(ask.error)}
        </p>
      ) : null}
    </>
  );
}
