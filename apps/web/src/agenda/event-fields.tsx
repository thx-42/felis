import {
  eventColors,
  eventReminderSchema,
  eventRepeatSchema,
  type SidebarMember,
} from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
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
  members: readonly SidebarMember[];
  onChange: (draft: EventDraft) => void;
};

function When({ draft, onChange }: Pick<Props, "draft" | "onChange">) {
  const { t } = useTranslation("rooms");
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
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

function Who({ draft, members, onChange }: Props) {
  const { t } = useTranslation("rooms");
  const agents = members.filter(
    (member) => member.kind === "agent" && !member.theirs,
  );
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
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

function Place({ draft, onChange }: Pick<Props, "draft" | "onChange">) {
  const { t } = useTranslation("rooms");
  const value = draft.location.trim();
  const href = /^https:\/\/\S+/i.test(value) ? value : null;
  return (
    <div className="grid gap-2">
      <Field label={t("agenda.event.location")}>
        <input
          className="input"
          value={draft.location}
          maxLength={500}
          autoComplete="off"
          placeholder={t("agenda.event.locationPlaceholder")}
          onChange={(event) =>
            onChange({ ...draft, location: event.target.value })
          }
        />
      </Field>
      {href ? (
        <a
          className="m-bt m-sm self-start no-underline"
          href={href}
          target="_blank"
          rel="noreferrer"
        >
          {t("agenda.event.openLocation")}
        </a>
      ) : null}
    </div>
  );
}

function With({ draft, members, onChange }: Props) {
  const { t } = useTranslation("rooms");
  const toggle = (memberId: string) =>
    onChange({
      ...draft,
      participants: draft.participants.includes(memberId)
        ? draft.participants.filter((one) => one !== memberId)
        : [...draft.participants, memberId],
    });
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="m-lb">{t("agenda.event.with")}</legend>
      <div className="m-chs">
        {members.map((member) => {
          const on = draft.participants.includes(member.id);
          return (
            <button
              key={member.id}
              type="button"
              aria-pressed={on}
              className={cn("inline-flex items-center gap-2", on && "m-on")}
              onClick={() => toggle(member.id)}
            >
              <MemberAvatar member={member} size={20} />
              {member.displayName}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Color({ draft, onChange }: Pick<Props, "draft" | "onChange">) {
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

function Reminder({ draft, onChange }: Pick<Props, "draft" | "onChange">) {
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

export function EventFields({ draft, members, onChange }: Props) {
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
      <When {...{ draft, onChange }} />
      <Who {...{ draft, members, onChange }} />
      <Place {...{ draft, onChange }} />
      <With {...{ draft, members, onChange }} />
      <Color {...{ draft, onChange }} />
      <Reminder {...{ draft, onChange }} />
    </>
  );
}
