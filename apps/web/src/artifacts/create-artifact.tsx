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
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { MenuSelect } from "../ui/menu-select.tsx";
import { AppIdeas, BlankBoards } from "./artifact-starters.tsx";
import { useAskForArtifact, useBlankDesign } from "./use-create-artifact.ts";

type Agent = SidebarMember & { agentId: string };

/** The agents one may talk to in private here: where an artifact is made. */
function agentsOf(members: readonly SidebarMember[]): Agent[] {
  return stillHere(members).filter(
    (member): member is Agent =>
      member.kind === "agent" &&
      member.agentId !== undefined &&
      !member.nascent &&
      !member.theirs &&
      !member.away,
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
    <fieldset className="seg" aria-label={t("create.kindLabel")}>
      {artifactKinds.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={kind === name}
          onClick={() => onKind(name)}
          className={cn(kind === name && "on")}
        >
          {t(`create.kind.${name}`)}
        </button>
      ))}
    </fieldset>
  );
}

type AskBoxProps = {
  kind: ArtifactKind;
  onKind: (kind: ArtifactKind) => void;
  text: string;
  onText: (text: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
  agents: readonly Agent[];
  agent: Agent | undefined;
  onAgent: (agentId: string) => void;
  canSend: boolean;
  onSend: () => void;
};

/** What to make, said in words, and the agent that makes it. */
function AskBox(props: AskBoxProps) {
  const { t } = useTranslation("artifacts");
  const { kind, agents, agent, onSend } = props;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
      className="flex flex-col gap-2 rounded-xl border border-line-2 bg-surface p-3 shadow-soft focus-within:shadow-[0_0_0_3px_var(--accent-soft)]"
    >
      <textarea
        ref={props.field}
        aria-label={t("create.fieldLabel")}
        placeholder={t(`create.placeholder.${kind}`)}
        rows={3}
        maxLength={10_000}
        value={props.text}
        onChange={(event) => props.onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSend();
        }}
        className="min-w-0 resize-none bg-transparent px-1 pt-1 outline-none placeholder:text-ink-3"
      />
      <div className="flex flex-wrap items-center gap-2">
        <KindSwitch kind={kind} onKind={props.onKind} />
        {agent ? (
          <MenuSelect
            label={t("create.agentLabel")}
            heading={t("create.agentLabel")}
            side="bottom"
            value={agent.agentId}
            onChange={props.onAgent}
            options={agents.map((member) => ({
              id: member.agentId,
              label: member.displayName,
              icon: <MemberAvatar member={member} size={20} />,
            }))}
          />
        ) : null}
        <Button
          type="submit"
          variant="accent"
          className="ml-auto"
          disabled={!props.canSend}
        >
          {t("create.send")}
        </Button>
      </div>
    </form>
  );
}

/** Nobody to make it yet: the way to a first agent. */
function NoAgent({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  const newAgent = useNewAgent();
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <p className="t2">{t("create.noAgent")}</p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => newAgent(workspaceId)}
      >
        {t("create.newAgent")}
      </Button>
    </div>
  );
}

/**
 * The top of the page: an app or a design is asked for in words, or a design
 * is started by hand on an empty board (D-236).
 */
export function CreateArtifact({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("artifacts");
  const members = useSidebar(workspaceId).data?.members;
  const agents = agentsOf(members ?? []);
  const [kind, setKind] = useState<ArtifactKind>("app");
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const ask = useAskForArtifact(workspaceId);
  const blank = useBlankDesign(workspaceId);
  const agent = agents.find((one) => one.agentId === chosen) ?? agents[0];
  const busy = ask.isPending || blank.isPending;
  const error = ask.error ?? blank.error;
  const canSend = agent !== undefined && text.trim() !== "" && !busy;
  const send = () => {
    if (!canSend) return;
    blank.reset();
    ask.mutate({ agentId: agent.agentId, kind, text: text.trim() });
  };
  return (
    <section
      aria-label={t("create.heading")}
      className="relative flex shrink-0 grow flex-col justify-center overflow-hidden px-7 py-10 max-md:px-4 max-md:py-6"
    >
      <span className="fade fade-down o-15" aria-hidden="true" />
      <div className="relative mx-auto grid w-full max-w-[960px] gap-4">
        <h2 className="h1 text-center">{t("create.heading")}</h2>
        {members !== undefined && agents.length === 0 ? (
          <NoAgent workspaceId={workspaceId} />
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
        />
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(error)}
          </p>
        ) : null}
        {kind === "app" ? (
          <AppIdeas
            onIdea={(idea) => {
              setText(idea);
              field.current?.focus();
            }}
          />
        ) : (
          <BlankBoards
            disabled={agent === undefined || busy}
            onFormat={(format, title) => {
              if (agent === undefined) return;
              ask.reset();
              blank.mutate({ agentId: agent.agentId, format, title });
            }}
          />
        )}
      </div>
    </section>
  );
}
