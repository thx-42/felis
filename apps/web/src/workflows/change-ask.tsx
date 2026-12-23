import { z } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useOpenDm } from "../dms/queries.ts";
import { Icon } from "../kit/icon.tsx";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { useMainAgent } from "../shell/use-main-agent.ts";

const sentSchema = z.looseObject({});

/** « Dis ce qui doit changer… »: writes to the automation's agent about it. */
export function ChangeAsk({
  workflow,
  agentId,
}: {
  workflow: { id: string; name: string };
  agentId?: string | undefined;
}) {
  const { t } = useTranslation("workflows");
  const agents = useAgents();
  const main = useMainAgent();
  const openDm = useOpenDm();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const recipient =
    main?.agent ?? agents.data?.agents.find((agent) => agent.id === agentId);
  const send = useMutation({
    mutationFn: async (input: { agentId: string; bodyMd: string }) => {
      const { threadId } = await openDm.mutateAsync(input.agentId);
      await api(
        `/api/threads/${encodeURIComponent(threadId)}/messages`,
        sentSchema,
        { body: { bodyMd: input.bodyMd } },
      );
      return { threadId };
    },
  });
  if (recipient === undefined) return null;
  const label = t("ask.label");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const request = text.trim();
    if (request === "" || send.isPending) return;
    send.mutate(
      {
        agentId: recipient.id,
        bodyMd: t("ask.message", {
          name: workflow.name,
          id: workflow.id,
          request,
        }),
      },
      {
        onSuccess: async ({ threadId }) => {
          setText("");
          await queryClient.invalidateQueries({ queryKey: ["dms"] });
          await navigate({
            to: "/w/$workspaceId/t/$threadId",
            params: { workspaceId: recipient.workspaceId, threadId },
          });
        },
      },
    );
  };
  return (
    <div className="wf-ask">
      <form className="m-askb" onSubmit={submit}>
        <Face who={recipient} size={30} />
        <input
          aria-label={label}
          placeholder={label}
          value={text}
          maxLength={4000}
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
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
