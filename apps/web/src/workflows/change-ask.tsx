import type { SidebarMember } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import type { WorkflowTalk } from "./use-workflow-talk.ts";

/** « Dis ce qui doit changer… »: the first words of the automation's own conversation. */
export function ChangeAsk({
  talk,
  recipient,
}: {
  talk: WorkflowTalk;
  recipient: SidebarMember | undefined;
}) {
  const { t } = useTranslation("workflows");
  const [text, setText] = useState("");
  const { send, conversation } = talk;
  const agentId = recipient?.agentId;
  if (recipient === undefined || agentId === undefined) return null;
  const label = t("ask.label");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const bodyMd = text.trim();
    if (bodyMd === "" || send.isPending) return;
    send.mutate({ agentId, bodyMd });
  };
  return (
    <div className="wf-ask">
      <form className="m-askb" onSubmit={submit}>
        <Face who={{ ...recipient, name: recipient.displayName }} size={30} />
        <input
          aria-label={label}
          placeholder={label}
          value={text}
          maxLength={4000}
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
        {conversation === undefined ? null : (
          <button
            type="button"
            className="m-ig"
            aria-label={t("ask.open")}
            title={t("ask.open")}
            onClick={() => talk.setOpen(true)}
          >
            <Icon name="chat" />
          </button>
        )}
        <button
          type="submit"
          className="m-send2"
          aria-label={t("ask.send")}
          disabled={send.isPending}
        >
          <Icon name="up" />
        </button>
      </form>
      {send.isError ? (
        <p role="alert" className="wf-trial-note">
          {errorText(send.error)}
        </p>
      ) : null}
    </div>
  );
}
