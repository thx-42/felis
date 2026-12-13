import type {
  AgentChangeView,
  AgentHierarchy,
  SidebarMember,
} from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentSelect } from "../picker/agent-select.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { useAnswerChange, useSaveHierarchy } from "./queries.ts";

const field = "input";

function MemberSelect(props: {
  label: string;
  value: string | null;
  options: readonly SidebarMember[];
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <AgentSelect
      label={props.label}
      value={props.value ?? ""}
      options={props.options.map((member) => ({
        ...member,
        id: member.handle,
      }))}
      placeholder={t("org.nobody")}
      clearable
      onChange={(value) => props.onChange(value || null)}
    />
  );
}

/** The heartbeat's rhythm and window, in the workspace's time. */
function HeartbeatFields({
  draft,
  setDraft,
}: {
  draft: AgentHierarchy;
  setDraft: (next: AgentHierarchy) => void;
}) {
  const { t } = useTranslation("rooms");
  const beat = draft.heartbeat;
  if (!beat) return null;
  return (
    <div className="flex gap-2">
      <label className="label flex flex-1 flex-col gap-1.5">
        {t("org.every")}
        <input
          type="number"
          min={5}
          max={1440}
          className={field}
          value={beat.everyMinutes}
          onChange={(event) =>
            setDraft({
              ...draft,
              heartbeat: {
                ...beat,
                everyMinutes: Number(event.target.value),
              },
            })
          }
        />
      </label>
      {(["from", "to"] as const).map((key) => (
        <label key={key} className="label flex flex-1 flex-col gap-1.5">
          {t(`org.${key}`)}
          <input
            type="time"
            className={field}
            value={beat[key] ?? ""}
            onChange={(event) => {
              const { [key]: _old, ...rest } = beat;
              const value = event.target.value;
              setDraft({
                ...draft,
                heartbeat: value ? { ...rest, [key]: value } : rest,
              });
            }}
          />
        </label>
      ))}
    </div>
  );
}

/** Heartbeat and the chief's approvals, the power-zone switches of the form. */
function Rhythm({
  draft,
  setDraft,
}: {
  draft: AgentHierarchy;
  setDraft: (next: AgentHierarchy) => void;
}) {
  const { t } = useTranslation("rooms");
  const beat = draft.heartbeat;
  const approve = draft.manageReports?.approve;
  const toggle = (key: "create" | "update" | "delete") =>
    approve &&
    setDraft({
      ...draft,
      manageReports: { approve: { ...approve, [key]: !approve[key] } },
    });
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-accent"
          role="switch"
          aria-checked={beat !== null}
          checked={beat !== null}
          onChange={() =>
            setDraft({
              ...draft,
              heartbeat: beat ? null : { everyMinutes: 30 },
            })
          }
        />
        {t("org.heartbeat")}
      </label>
      {beat ? <HeartbeatFields draft={draft} setDraft={setDraft} /> : null}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-accent"
          role="switch"
          aria-checked={approve !== undefined}
          checked={approve !== undefined}
          onChange={() =>
            setDraft({
              ...draft,
              manageReports: approve
                ? null
                : { approve: { create: true, update: true, delete: true } },
            })
          }
        />
        {t("org.manages")}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-accent"
          role="switch"
          aria-checked={draft.launchGoals}
          checked={draft.launchGoals}
          onChange={() =>
            setDraft({ ...draft, launchGoals: !draft.launchGoals })
          }
        />
        {t("org.launchGoals")}
      </label>
      {approve ? (
        <fieldset className="flex flex-col gap-1 pl-4 text-sm">
          <legend className="label">{t("org.approvals")}</legend>
          {(["create", "update", "delete"] as const).map((key) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-accent"
                checked={approve[key]}
                onChange={() => toggle(key)}
              />
              {t(`org.approve.${key}`)}
            </label>
          ))}
        </fieldset>
      ) : null}
    </>
  );
}

/** One agent, over the chart: its direct line, rhythm, reports, history. */
export function AgentPanel({
  workspaceId,
  member,
  hierarchy,
  members,
  changes,
  onClose,
}: {
  workspaceId: string;
  member: SidebarMember;
  hierarchy: AgentHierarchy;
  members: readonly SidebarMember[];
  changes: readonly AgentChangeView[];
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [draft, setDraft] = useState(hierarchy);
  const save = useSaveHierarchy(member.agentId ?? "");
  const humans = members.filter((entry) => entry.kind === "human");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(draft);
  };
  return (
    <aside className="pop absolute top-3 right-3 z-20 flex max-h-[calc(100%-1.5rem)] w-96 flex-col gap-3 overflow-y-auto px-[18px] py-4">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
        <h2 className="h2">{member.displayName}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("org.close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <MemberSelect
          label={t("org.directLine")}
          value={draft.directLine}
          options={humans}
          onChange={(directLine) => setDraft({ ...draft, directLine })}
        />
        <Rhythm draft={draft} setDraft={setDraft} />
        {save.error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(save.error)}
          </p>
        ) : null}
        <Button type="submit" variant="accent" disabled={save.isPending}>
          {save.isSuccess && JSON.stringify(save.data) === JSON.stringify(draft)
            ? t("org.saved")
            : t("org.save")}
        </Button>
      </form>
      <ChangeHistory workspaceId={workspaceId} changes={changes} />
    </aside>
  );
}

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
    <section className="flex flex-col gap-2">
      <h3 className="eyebrow">{t("org.history")}</h3>
      {changes.map((change) => (
        <p
          key={change.id}
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          <span>
            {t(`org.change.${change.kind}`, { name: change.name })} ·{" "}
            {new Date(change.createdAt).toLocaleDateString(i18n.language)} ·{" "}
            {t(`org.status.${change.status}`)}
          </span>
          {change.status === "applied" ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => answer.mutate({ id: change.id, answer: "undo" })}
            >
              {t("org.undo")}
            </Button>
          ) : null}
        </p>
      ))}
      {answer.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(answer.error)}
        </p>
      ) : null}
    </section>
  );
}
