import { eventRepeatSchema, type SidebarMember } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AgentSelect } from "../picker/agent-select.tsx";
import { Select } from "../ui/select.tsx";
import { type EventDraft, withStart } from "./event-draft.ts";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child
    <label className="field">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

type Props = {
  draft: EventDraft;
  agents: readonly SidebarMember[];
  onChange: (draft: EventDraft) => void;
};

function When({ draft, onChange }: Omit<Props, "agents">) {
  const { t } = useTranslation("rooms");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("agenda.event.start")}>
        <input
          type="datetime-local"
          className="input num font-normal"
          value={draft.start}
          onChange={(event) => onChange(withStart(draft, event.target.value))}
        />
      </Field>
      <Field label={t("agenda.event.end")}>
        <input
          type="datetime-local"
          className="input num font-normal"
          value={draft.end}
          min={draft.start}
          onChange={(event) => onChange({ ...draft, end: event.target.value })}
        />
      </Field>
    </div>
  );
}

function Who({ draft, agents, onChange }: Props) {
  const { t } = useTranslation("rooms");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("agenda.event.repeat")}>
        <Select
          label={t("agenda.event.repeat")}
          value={draft.repeat}
          options={eventRepeatSchema.options.map((repeat) => ({
            id: repeat,
            label: t(`agenda.event.repeats.${repeat}`),
          }))}
          onChange={(repeat) =>
            onChange({ ...draft, repeat: eventRepeatSchema.parse(repeat) })
          }
        />
      </Field>
      <AgentSelect
        label={t("agenda.event.agent")}
        value={draft.agentMemberId}
        options={agents}
        placeholder={t("agenda.event.pickAgent")}
        onChange={(agentMemberId) => onChange({ ...draft, agentMemberId })}
      />
    </div>
  );
}

export function EventFields({ draft, agents, onChange }: Props) {
  const { t } = useTranslation("rooms");
  return (
    <>
      <Field label={t("agenda.event.title")}>
        <input
          className="input"
          value={draft.title}
          maxLength={120}
          autoComplete="off"
          onChange={(event) =>
            onChange({ ...draft, title: event.target.value })
          }
        />
      </Field>
      <Field label={t("agenda.event.description")}>
        <textarea
          className="textarea min-h-[84px]"
          rows={4}
          maxLength={4000}
          value={draft.description}
          placeholder={t("agenda.event.descriptionPlaceholder")}
          onChange={(event) =>
            onChange({ ...draft, description: event.target.value })
          }
        />
      </Field>
      <When draft={draft} onChange={onChange} />
      <Who draft={draft} agents={agents} onChange={onChange} />
    </>
  );
}
