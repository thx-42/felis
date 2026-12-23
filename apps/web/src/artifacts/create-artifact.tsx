import {
  type ArtifactKind,
  artifactKinds,
  type SidebarMember,
} from "@felis/shared";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useNewAgent } from "../birth/new-agent.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { MenuSelect } from "../ui/menu-select.tsx";
import { useAskForArtifact } from "./use-create-artifact.ts";

export type AgentOption = SidebarMember & { agentId: string };

/** The agents one may talk to in private here: where an artifact is made. */
export function useArtifactAgents(workspaceId: string): {
  members: SidebarMember[] | undefined;
  agents: AgentOption[];
} {
  const members = useSidebar(workspaceId).data?.members;
  const agents = stillHere(members ?? []).filter(
    (member): member is AgentOption =>
      member.kind === "agent" &&
      member.agentId !== undefined &&
      !member.nascent &&
      !member.theirs,
  );
  return { members, agents };
}

/** Nobody to make it yet: the way to a first agent. */
export function NoAgentPanel({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  const newAgent = useNewAgent();
  return (
    <div className="m-pan m-mk-card">
      <p className="m-hint2">{t("create.noAgent")}</p>
      <button
        type="button"
        className="m-bt m-sm"
        onClick={() => newAgent(workspaceId)}
      >
        {t("create.newAgent")}
      </button>
    </div>
  );
}

function KindSwitch({
  kind,
  onKind,
}: {
  kind: ArtifactKind;
  onKind: (kind: ArtifactKind) => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <fieldset className="m-set0 m-mk-kind">
      <legend className="sr-only">{t("create.kindLabel")}</legend>
      <span className="m-sgm">
        {artifactKinds.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={kind === name}
            onClick={() => onKind(name)}
            className={kind === name ? "m-on" : undefined}
          >
            {t(`create.kind.${name}`)}
          </button>
        ))}
      </span>
    </fieldset>
  );
}

type AskBoxProps = {
  kind: ArtifactKind;
  onKind: (kind: ArtifactKind) => void;
  text: string;
  onText: (text: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
  agents: readonly AgentOption[];
  agent: AgentOption | undefined;
  onAgent: (agentId: string) => void;
  canSend: boolean;
  onSend: () => void;
  error: Error | null;
};

/** What to make, said in words, and the agent that makes it. */
function AskBox(props: AskBoxProps) {
  const { t } = useTranslation("artifacts");
  const { kind, agents, agent, onSend, error } = props;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
      className="m-mk-sheet-form"
    >
      <textarea
        ref={props.field}
        aria-label={t("create.fieldLabel")}
        placeholder={t(`create.placeholder.${kind}`)}
        rows={4}
        maxLength={10_000}
        value={props.text}
        onChange={(event) => props.onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSend();
        }}
        className="m-fld"
      />
      <div className="m-flx flex-wrap">
        <KindSwitch kind={kind} onKind={props.onKind} />
        {agent ? (
          <span className="m-mk-agent">
            {t("create.agentLabel")}
            <MenuSelect
              label={t("create.agentLabel")}
              heading={t("create.agentLabel")}
              side="bottom"
              inline
              value={agent.agentId}
              onChange={props.onAgent}
              className="m-mk-pick"
              options={agents.map((member) => ({
                id: member.agentId,
                label: member.displayName,
                icon: <MemberAvatar member={member} size={20} />,
              }))}
            />
          </span>
        ) : null}
      </div>
      {error === null ? null : (
        <p role="alert" className="m-err-text">
          {errorText(error)}
        </p>
      )}
      <button type="submit" className="m-bt m-go" disabled={!props.canSend}>
        {t("create.send")}
      </button>
    </form>
  );
}

/**
 * Asking for an app or a design, from the gallery's field (D-236): one sheet
 * with the words, the kind and the agent that makes it.
 */
export function CreateArtifact({
  workspaceId,
  initialText = "",
  initialKind = "app",
  onClose,
}: {
  workspaceId: string;
  initialText?: string;
  initialKind?: ArtifactKind;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const { members, agents } = useArtifactAgents(workspaceId);
  const [kind, setKind] = useState(initialKind);
  const [text, setText] = useState(initialText);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const ask = useAskForArtifact(workspaceId);
  const agent = agents.find((one) => one.agentId === chosen) ?? agents[0];
  const canSend = agent !== undefined && text.trim() !== "" && !ask.isPending;
  const send = () => {
    if (!canSend) return;
    ask.mutate({ agentId: agent.agentId, kind, text: text.trim() });
  };
  return (
    <Sheet title={t("create.heading")} onClose={onClose} wide>
      {members !== undefined && agents.length === 0 ? (
        <NoAgentPanel workspaceId={workspaceId} />
      ) : null}
      <AskBox
        kind={kind}
        onKind={setKind}
        text={text}
        onText={setText}
        field={field}
        agents={agents}
        agent={agent}
        onAgent={setChosen}
        canSend={canSend}
        onSend={send}
        error={ask.error}
      />
    </Sheet>
  );
}
