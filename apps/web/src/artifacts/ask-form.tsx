import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../chat/mentions.tsx";
import { Icon } from "./design-icons.tsx";
import type { useAddComment } from "./design-queries.ts";

const ideas = ["airy", "variants", "dark"] as const;

/** The name of the agent who made the design, to ask it. */
export function useAgentName(authorMemberId: string | null | undefined) {
  const { t } = useTranslation("artifacts");
  const members = useMembers();
  return (
    members.find((member) => member.id === authorMemberId)?.displayName ??
    t("design.agent")
  );
}

/** The bubble's field: who is asked, about what, and a few ideas. */
export function AskForm({
  agent,
  subject,
  maxLength,
  add,
  onSubmit,
  onClose,
}: {
  agent: string;
  subject: string | undefined;
  maxLength: number;
  add: ReturnType<typeof useAddComment>;
  onSubmit: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const [text, setText] = useState("");
  const label = t("design.askField", { agent });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() !== "") onSubmit(text.trim());
  };
  return (
    <form className="grid gap-2.5" onSubmit={submit}>
      <div className="flex min-w-0 items-center gap-2 text-[13px]">
        <b className="font-semibold">{agent}</b>
        {subject ? (
          <>
            <span className="t3">·</span>
            <span className="chip accent truncate">{subject}</span>
          </>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <input
          // biome-ignore lint/a11y/noAutofocus: the bubble opens on the human's click, to be written in.
          autoFocus
          value={text}
          maxLength={maxLength}
          aria-label={label}
          placeholder={label}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClose();
          }}
          className="input h-8 min-w-0 flex-1"
        />
        <button
          type="submit"
          aria-label={t("design.send")}
          className="btn btn-accent size-8 flex-none p-0"
          disabled={add.isPending || text.trim() === ""}
        >
          <Icon name="send" size={16} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {ideas.map((idea) => (
          <button
            key={idea}
            type="button"
            className="chip"
            onClick={() => setText(t(`design.askIdeas.${idea}`))}
          >
            {t(`design.askIdeas.${idea}`)}
          </button>
        ))}
      </div>
      {add.error ? (
        <small role="alert" className="text-xs text-danger">
          {add.error.message}
        </small>
      ) : null}
    </form>
  );
}
