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
  add,
  onSubmit,
  onClose,
}: {
  agent: string;
  subject: string | undefined;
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
    <form className="m-mkform" onSubmit={submit}>
      <div className="m-flx" style={{ fontSize: 13 }}>
        <b style={{ fontWeight: 600 }}>{agent}</b>
        {subject ? (
          <>
            <span className="m-hint2">·</span>
            <span className="m-pc2 m-a truncate">{subject}</span>
          </>
        ) : null}
      </div>
      <div className="m-flx">
        <input
          // biome-ignore lint/a11y/noAutofocus: the bubble opens on the human's click, to be written in.
          autoFocus
          value={text}
          maxLength={2000}
          aria-label={label}
          placeholder={label}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClose();
          }}
          className="m-fld min-w-0 flex-1"
          style={{ height: 40 }}
        />
        <button
          type="submit"
          aria-label={t("design.send")}
          className="m-send2"
          disabled={add.isPending || text.trim() === ""}
        >
          <Icon name="send" />
        </button>
      </div>
      <div className="m-chs">
        {ideas.map((idea) => (
          <button
            key={idea}
            type="button"
            className="m-askidea"
            onClick={() => setText(t(`design.askIdeas.${idea}`))}
          >
            {t(`design.askIdeas.${idea}`)}
          </button>
        ))}
      </div>
      {add.error ? (
        <small role="alert" className="m-err-text">
          {add.error.message}
        </small>
      ) : null}
    </form>
  );
}
