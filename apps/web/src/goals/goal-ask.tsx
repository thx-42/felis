import type { SidebarMember } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Approval } from "../chat/approval.tsx";
import { HandoverPanel } from "../chat/handover-panel.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { openChoices, openHandover } from "../chat/open-cards.ts";
import { useThread } from "../chat/use-thread.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";

type Thread = ReturnType<typeof useThread>;
type Run = (act: () => Promise<void>) => void;

/** The words of an answer, when none of the buttons says it. */
function Answer({
  busy,
  picked,
  onSend,
}: {
  busy: boolean;
  picked: readonly string[];
  onSend: (answer: string) => void;
}) {
  const { t } = useTranslation("goals");
  const [text, setText] = useState("");
  const answer = [...picked, text.trim()].filter(Boolean).join(", ");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (answer) onSend(answer);
  };
  return (
    <form className="m-askb" onSubmit={submit}>
      <input
        aria-label={t("ask.answer")}
        placeholder={t("ask.answer")}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {answer ? (
        <button
          type="submit"
          className="m-send2 visible!"
          aria-label={t("ask.send")}
          disabled={busy}
        >
          <Icon name="up" />
        </button>
      ) : null}
    </form>
  );
}

/** A question in words, with its answers as buttons when it has some. */
function Question({
  thread,
  member,
  busy,
  run,
}: {
  thread: Thread;
  member: SidebarMember | undefined;
  busy: boolean;
  run: Run;
}) {
  const { t } = useTranslation("goals");
  const [picked, setPicked] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const card = thread.state ? openChoices(thread.state) : undefined;
  const asked = card?.question ?? thread.state?.messages.at(-1)?.bodyMd ?? "";
  const options = card?.options ?? [];
  const pick = (option: string) => {
    if (!card?.multiple) return run(() => thread.post(option));
    setPicked((now) =>
      now.includes(option)
        ? now.filter((one) => one !== option)
        : [...now, option],
    );
  };
  const free = options.length === 0 || card?.multiple || writing;
  return (
    <>
      <div className="m-gq">
        <MemberAvatar member={member} size={26} />
        <Markdown text={asked} />
      </div>
      {options.length > 0 ? (
        <span className="m-chs">
          {options.map((option, index) => (
            <button
              key={option}
              type="button"
              disabled={busy}
              title={card?.details?.[index]}
              aria-pressed={
                card?.multiple ? picked.includes(option) : undefined
              }
              className={cn(
                "py-2 text-left",
                picked.includes(option) && "m-on",
              )}
              onClick={() => pick(option)}
            >
              {option}
            </button>
          ))}
          {free ? null : (
            <button
              type="button"
              className="border-dashed! text-ink-2!"
              onClick={() => setWriting(true)}
            >
              {t("ask.other")}
            </button>
          )}
        </span>
      ) : null}
      {free ? (
        <Answer
          busy={busy}
          picked={picked}
          onSend={(answer) => run(() => thread.post(answer))}
        />
      ) : null}
    </>
  );
}

/**
 * What an agent of the goal waits for, answered without leaving its page: a
 * question, an action to allow, or its computer handed over.
 */
export function GoalAsk({
  workspaceId,
  threadId,
  member,
}: {
  workspaceId: string;
  threadId: string;
  member: SidebarMember | undefined;
}) {
  const { t } = useTranslation("goals");
  const thread = useThread(workspaceId, threadId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const run: Run = (act) => {
    setBusy(true);
    setError(undefined);
    act()
      .catch(setError)
      .finally(() => setBusy(false));
  };
  const { state } = thread;
  if (!state?.runs.some((one) => one.status === "waiting")) return null;
  const name = member?.displayName ?? "";
  const pending = state.toolCalls.find((call) => call.status === "pending");
  const handover = openHandover(state);
  return (
    <section aria-label={t("ask.label", { name })}>
      {pending ? (
        <Approval
          call={pending}
          agentName={name}
          selfMemberId={state.selfMemberId}
          onDecide={async (decision) =>
            run(() => thread.decide(pending.id, decision))
          }
        />
      ) : handover ? (
        <HandoverPanel
          card={handover.card}
          agentId={member?.agentId}
          agentName={name}
          onAnswer={thread.handover}
          withReason
        />
      ) : (
        <Question
          key={state.messages.at(-1)?.id}
          thread={thread}
          member={member}
          busy={busy}
          run={run}
        />
      )}
      {error === undefined ? null : (
        <p role="alert" className="text-[13px] text-danger">
          {errorText(error as Error)}
        </p>
      )}
    </section>
  );
}
