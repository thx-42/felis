import type { SidebarMember } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Approval } from "../chat/approval.tsx";
import { HandoverPanel } from "../chat/handover-panel.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { openChoices, openHandover } from "../chat/open-cards.ts";
import { useThread } from "../chat/use-thread.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";

type Thread = ReturnType<typeof useThread>;
type Run = (act: () => Promise<void>) => void;

/** A question in words, with its answers as buttons when it has some. */
function Question({
  thread,
  busy,
  run,
}: {
  thread: Thread;
  busy: boolean;
  run: Run;
}) {
  const { t } = useTranslation("goals");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const card = thread.state ? openChoices(thread.state) : undefined;
  const asked = card?.question ?? thread.state?.messages.at(-1)?.bodyMd ?? "";
  const answer = [...picked, text.trim()].filter(Boolean).join(", ");
  const pick = (option: string) => {
    if (!card?.multiple) return run(() => thread.post(option));
    setPicked((now) =>
      now.includes(option)
        ? now.filter((one) => one !== option)
        : [...now, option],
    );
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (answer) run(() => thread.post(answer));
  };
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <div className="font-semibold">
        <Markdown text={asked} />
      </div>
      {card && card.options.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {card.options.map((option, index) => (
            <button
              key={option}
              type="button"
              disabled={busy}
              title={card.details?.[index]}
              aria-pressed={card.multiple ? picked.includes(option) : undefined}
              className={cn(
                "btn btn-sm h-auto min-h-8 whitespace-normal py-1 text-left",
                picked.includes(option) && "border-accent bg-hover",
              )}
              onClick={() => pick(option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          aria-label={t("ask.answer")}
          placeholder={t("ask.answer")}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" variant="accent" disabled={busy || !answer}>
          {t("ask.send")}
        </Button>
      </div>
    </form>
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
  bare = false,
}: {
  workspaceId: string;
  threadId: string;
  member: SidebarMember | undefined;
  /** Inside a card of its own, on the Goals page. */
  bare?: boolean;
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
    <section
      aria-label={t("ask.label", { name })}
      className={cn(
        "flex flex-none flex-col gap-3 text-sm",
        !bare &&
          "card mx-4 mb-3 max-h-[50%] overflow-y-auto border-warn/30 p-4",
      )}
    >
      <p className="t2 flex items-center gap-2 text-[13px]">
        {bare ? null : <span className="dot warn" aria-hidden="true" />}
        {t("ask.label", { name })}
      </p>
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
