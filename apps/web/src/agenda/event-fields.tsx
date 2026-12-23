import {
  eventColors,
  eventReminderSchema,
  eventRepeatSchema,
  type SidebarMember,
} from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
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

function Color({ draft, onChange }: Omit<Props, "agents">) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="m-lb">{t("agenda.event.color")}</legend>
      <div className="m-hub">
        {eventColors.map((hue) => (
          <button
            key={hue}
            type="button"
            aria-pressed={draft.color === hue}
            aria-label={t(`agenda.event.colors.${hue}`)}
            title={t(`agenda.event.colors.${hue}`)}
            className={cn(draft.color === hue && "m-on")}
            style={skin({ h: hue })}
            onClick={() =>
              onChange({ ...draft, color: draft.color === hue ? null : hue })
            }
          />
        ))}
      </div>
    </fieldset>
  );
}

function Reminder({ draft, onChange }: Omit<Props, "agents">) {
  const { t } = useTranslation("rooms");
  return (
    <Field label={t("agenda.event.reminder")}>
      <Select
        label={t("agenda.event.reminder")}
        value={draft.reminder}
        options={eventReminderSchema.options.map((reminder) => ({
          id: reminder,
          label: t(`agenda.event.reminders.${reminder}`),
        }))}
        onChange={(reminder) =>
          onChange({
            ...draft,
            reminder: eventReminderSchema.parse(reminder),
          })
        }
      />
    </Field>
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
      <Color draft={draft} onChange={onChange} />
      <Reminder draft={draft} onChange={onChange} />
    </>
  );
}
