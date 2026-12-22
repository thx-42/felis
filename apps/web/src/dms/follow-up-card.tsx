import type { FollowUp, FollowUpDecide } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { FollowUpDraft } from "./follow-up-draft.tsx";
import { useDecideFollowUp, useFollowUps } from "./follow-up-queries.ts";

type CheckKey = "calendar" | "reminder" | "mail";
type Checks = Record<CheckKey, boolean>;

function initialChecks(followUp: FollowUp): Checks {
  return {
    calendar: followUp.dueDate !== null,
    reminder: followUp.dueDate !== null,
    mail: followUp.replyTo !== null,
  };
}

function decideBody(
  followUp: FollowUp,
  checks: Checks,
  draft: string,
): FollowUpDecide {
  const mail = followUp.replyTo !== null && checks.mail;
  const text = followUp.draft === null ? "" : draft.trim();
  return {
    calendar: followUp.dueDate !== null && checks.calendar,
    reminder: followUp.dueDate !== null && checks.reminder,
    mail,
    ...(mail && text !== "" ? { draft: text } : {}),
  };
}

function CheckBox(props: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  note?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.target.checked)}
      />
      <span className="min-w-0 flex-1">
        {props.label}
        {props.note ? (
          <span className="t3 block text-xs">{props.note}</span>
        ) : null}
      </span>
    </label>
  );
}

function FollowUpFields({
  followUp,
  checks,
  onChange,
}: {
  followUp: FollowUp;
  checks: Checks;
  onChange: (key: CheckKey, checked: boolean) => void;
}) {
  const { t } = useTranslation("people");
  return (
    <div className="flex flex-col gap-2">
      {followUp.dueDate === null ? null : (
        <>
          <CheckBox
            label={t("followUps.calendar")}
            checked={checks.calendar || followUp.done.calendar !== null}
            disabled={followUp.done.calendar !== null}
            onChange={(checked) => onChange("calendar", checked)}
          />
          <CheckBox
            label={t("followUps.reminder")}
            checked={checks.reminder || followUp.done.reminder}
            disabled={followUp.done.reminder}
            onChange={(checked) => onChange("reminder", checked)}
          />
        </>
      )}
      {followUp.replyTo === null ? null : (
        <CheckBox
          label={t(
            followUp.draft === null ? "followUps.mail" : "followUps.mailDraft",
            { address: followUp.replyTo },
          )}
          checked={checks.mail || followUp.done.mail}
          disabled={followUp.done.mail}
          {...(followUp.replyConfidence < 90
            ? { note: t("followUps.verify") }
            : {})}
          onChange={(checked) => onChange("mail", checked)}
        />
      )}
    </div>
  );
}

function ReplyForm(props: { busy: boolean; onText: (text: string) => void }) {
  const { t } = useTranslation("people");
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed !== "") props.onText(trimmed);
  };
  return (
    <form className="flex items-center gap-2" onSubmit={submit}>
      <input
        className="input flex-1"
        value={text}
        placeholder={t("followUps.replyPlaceholder")}
        onChange={(event) => setText(event.target.value)}
      />
      <Button
        type="submit"
        variant="secondary"
        size="icon"
        aria-label={t("followUps.send")}
        disabled={props.busy}
      >
        ↑
      </Button>
    </form>
  );
}

function FollowUpHeader({
  workspaceId,
  followUp,
}: {
  workspaceId: string;
  followUp: FollowUp;
}) {
  const { t } = useTranslation("people");
  return (
    <>
      <h3 className="text-[15px] leading-snug font-semibold">
        {t(
          followUp.draft === null ? "followUps.title" : "followUps.draftTitle",
        )}
      </h3>
      <p className="text-sm font-medium wrap-anywhere">{followUp.title}</p>
      {followUp.question ? (
        <p className="text-sm wrap-anywhere">{followUp.question}</p>
      ) : null}
      <p className="text-xs text-ink-3">
        {t("followUps.document")}{" "}
        <Link
          className="text-accent underline"
          to="/w/$workspaceId/library"
          params={{ workspaceId }}
          search={{ tab: "files", file: followUp.document.path }}
        >
          {followUp.document.name}
        </Link>
      </p>
    </>
  );
}

function FollowUpActions(props: {
  busy: boolean;
  error: unknown;
  onStart: () => void;
  onDecide: (input: FollowUpDecide) => void;
}) {
  const { t } = useTranslation("people");
  return (
    <>
      {props.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(props.error)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="accent" disabled={props.busy} onClick={props.onStart}>
          {t("followUps.start")}
        </Button>
        <Button
          variant="secondary"
          disabled={props.busy}
          onClick={() =>
            props.onDecide({ calendar: false, reminder: false, mail: false })
          }
        >
          {t("followUps.dismiss")}
        </Button>
      </div>
    </>
  );
}

/** One proposed follow-up in Today: what to do after a read document. */
export function FollowUpCard({
  workspaceId,
  followUp,
}: {
  workspaceId: string;
  followUp: FollowUp;
}) {
  const decide = useDecideFollowUp(workspaceId);
  const [checks, setChecks] = useState(() => initialChecks(followUp));
  // Their corrections; the agent's own words until then.
  const [edited, setEdited] = useState<string | null>(null);
  const draft = edited ?? followUp.draft ?? "";
  const send = (input: FollowUpDecide) =>
    decide.mutate({ id: followUp.id, input });
  const change = (key: CheckKey, checked: boolean) =>
    setChecks((current) => ({ ...current, [key]: checked }));
  /** A reply sent with one's own words decides the follow-up with the message. */
  const answer = (text: string) =>
    send({ calendar: false, reminder: false, mail: false, text });
  return (
    <div className="mb-3 flex flex-col gap-3 rounded-lg border border-line-2 bg-surface p-4">
      <FollowUpHeader workspaceId={workspaceId} followUp={followUp} />
      <FollowUpDraft
        workspaceId={workspaceId}
        followUp={followUp}
        text={draft}
        onText={setEdited}
      />
      <FollowUpFields followUp={followUp} checks={checks} onChange={change} />
      <FollowUpActions
        busy={decide.isPending}
        error={decide.error}
        onStart={() => send(decideBody(followUp, checks, draft))}
        onDecide={send}
      />
      <ReplyForm busy={decide.isPending} onText={answer} />
    </div>
  );
}

/** The follow-up cards waiting in Today. */
export function FollowUps({ workspaceId }: { workspaceId: string }) {
  const followUps = useFollowUps(workspaceId).data ?? [];
  if (followUps.length === 0) return null;
  return (
    <div className="flex flex-col">
      {followUps.map((followUp) => (
        <FollowUpCard
          key={followUp.id}
          workspaceId={workspaceId}
          followUp={followUp}
        />
      ))}
    </div>
  );
}
