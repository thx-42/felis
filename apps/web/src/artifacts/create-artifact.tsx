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
import { Dither } from "../kit/bits.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { MenuSelect } from "../ui/menu-select.tsx";
import { AppIdeas, BlankBoards } from "./artifact-starters.tsx";
import { useAskForArtifact, useBlankDesign } from "./use-create-artifact.ts";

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

/** What is being asked for: the words, the kind, and the agent that makes it. */
function useAskForm(
  workspaceId: string,
  initial: { kind: ArtifactKind; text: string },
) {
  const { members, agents } = useArtifactAgents(workspaceId);
  const [kind, setKind] = useState(initial.kind);
  const [text, setText] = useState(initial.text);
  const [chosen, setChosen] = useState<string>();
  const ask = useAskForArtifact(workspaceId);
  const agent = agents.find((one) => one.agentId === chosen) ?? agents[0];
  const canSend = agent !== undefined && text.trim() !== "" && !ask.isPending;
  const send = () => {
    if (canSend)
      ask.mutate({ agentId: agent.agentId, kind, text: text.trim() });
  };
  return {
    nobody: members !== undefined && agents.length === 0,
    ...{ agents, agent, setChosen, kind, setKind, text, setText },
    ...{ canSend, send, pending: ask.isPending, error: ask.error },
  };
}
type AskForm = ReturnType<typeof useAskForm>;

function AgentPick({ form }: { form: AskForm }) {
  const { t } = useTranslation("artifacts");
  if (form.agent === undefined) return null;
  return (
    <MenuSelect
      label={t("create.agentLabel")}
      heading={t("create.agentLabel")}
      side="bottom"
      inline
      value={form.agent.agentId}
      onChange={form.setChosen}
      className="m-mk-pick"
      options={form.agents.map((member) => ({
        id: member.agentId,
        label: member.displayName,
        icon: <MemberAvatar member={member} size={20} />,
      }))}
    />
  );
}

/** What to make, said in words, and the agent that makes it. */
function AskBox({
  form,
  field,
}: {
  form: AskForm;
  field: RefObject<HTMLTextAreaElement | null>;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        form.send();
      }}
      className="m-mkask"
    >
      <textarea
        ref={field}
        aria-label={t("create.fieldLabel")}
        placeholder={t(`create.placeholder.${form.kind}`)}
        rows={3}
        maxLength={10_000}
        value={form.text}
        onChange={(event) => form.setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          form.send();
        }}
      />
      <div>
        <KindSwitch kind={form.kind} onKind={form.setKind} />
        <AgentPick form={form} />
        <button
          type="submit"
          className="m-bt m-go m-sm"
          disabled={!form.canSend}
        >
          {t("create.send")}
        </button>
      </div>
    </form>
  );
}

function Failure({ error }: { error: Error | null }) {
  if (error === null) return null;
  return (
    <p role="alert" className="m-err-text">
      {errorText(error)}
    </p>
  );
}

/** Asking for an app or a design from elsewhere, over the page (D-236). */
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
  const field = useRef<HTMLTextAreaElement>(null);
  const form = useAskForm(workspaceId, {
    kind: initialKind,
    text: initialText,
  });
  return (
    <Sheet title={t("create.heading")} onClose={onClose} wide>
      {form.nobody ? <NoAgentPanel workspaceId={workspaceId} /> : null}
      <AskBox form={form} field={field} />
      <Failure error={form.error} />
    </Sheet>
  );
}

/**
 * The top of the page: an app or a design is asked for in words, helped by an
 * idea, or a design is started by hand on an empty board (D-236).
 */
export function CreateHere({
  workspaceId,
  onModels,
}: {
  workspaceId: string;
  onModels: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const field = useRef<HTMLTextAreaElement>(null);
  const form = useAskForm(workspaceId, { kind: "app", text: "" });
  const blank = useBlankDesign(workspaceId);
  const { agent } = form;
  return (
    <section aria-label={t("create.heading")} className="m-mkhero">
      <Dither />
      <div>
        <h2>{t("create.heading")}</h2>
        {form.nobody ? <NoAgentPanel workspaceId={workspaceId} /> : null}
        <AskBox form={form} field={field} />
        <Failure error={form.error ?? blank.error} />
        {form.kind === "app" ? (
          <AppIdeas
            onIdea={(idea) => {
              form.setText(idea);
              field.current?.focus();
            }}
          />
        ) : (
          <>
            <BlankBoards
              disabled={agent === undefined || form.pending || blank.isPending}
              onFormat={(format, title) => {
                if (agent !== undefined)
                  blank.mutate({ agentId: agent.agentId, format, title });
              }}
            />
            <button type="button" className="m-mkmore" onClick={onModels}>
              {t("list.templatesTitle")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
