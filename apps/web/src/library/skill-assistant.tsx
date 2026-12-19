import { type AgentSummary, messageSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { useOpenDm } from "../dms/queries.ts";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";

export function skillAgents(
  agents: readonly Pick<
    AgentSummary,
    "workspaceId" | "nascent" | "id" | "name"
  >[],
  workspaceId: string,
) {
  return agents
    .filter((agent) => agent.workspaceId === workspaceId && !agent.nascent)
    .map(({ id, name }) => ({ id, label: name }));
}

function useStartSkill(workspaceId: string, agentId: string, idea: string) {
  const { t } = useTranslation("rooms");
  const dm = useOpenDm();
  const enter = useEnterThread(workspaceId);
  return useMutation({
    mutationFn: async () => {
      const home = await dm.mutateAsync(agentId);
      const thread = await newThread(home.threadId, t("library.skills.new"));
      const bodyMd = t("library.skills.prompt", { idea: idea.trim() });
      await api(
        `/api/threads/${encodeURIComponent(thread.id)}/messages`,
        messageSchema,
        { body: { bodyMd } },
      );
      await enter(thread.id);
    },
  });
}

export function SkillAssistant({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const [opened, setOpened] = useState(false);
  return (
    <details
      onToggle={() => setOpened(true)}
      className="peer card mx-auto mb-5 w-full max-w-[720px] p-4"
    >
      <summary className="cursor-pointer text-sm font-semibold text-accent">
        {t("library.skills.assist")}
      </summary>
      <div className="mt-3">
        {opened && <RequestForm workspaceId={workspaceId} />}
      </div>
    </details>
  );
}

function RequestForm({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "panel", "projects", "common"]);
  const agents = useAgents();
  const options = skillAgents(agents.data?.agents ?? [], workspaceId);
  const [picked, setPicked] = useState("");
  const [idea, setIdea] = useState("");
  const agentId = picked || options[0]?.id || "";
  const start = useStartSkill(workspaceId, agentId, idea);
  if (agents.isPending) return <p>{t("common:loading")}</p>;
  if (agents.error) return <p role="alert">{errorText(agents.error)}</p>;
  if (!options.length) return <p>{t("projects:settings.noAgents")}</p>;
  const ready =
    idea.trim() && options.some(({ id }) => id === agentId) && !start.isPending;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) start.mutate();
      }}
    >
      <Select
        label={t("panel:pickAgent")}
        options={options}
        value={agentId}
        onChange={setPicked}
        disabled={start.isPending}
      />
      <label className="label flex flex-col gap-2">
        {t("library.skills.request")}
        <textarea
          className="input h-28 font-normal"
          required
          maxLength={4000}
          value={idea}
          disabled={start.isPending}
          onChange={(event) => setIdea(event.target.value)}
        />
      </label>
      {start.error ? (
        <p role="alert" className="text-danger">
          {errorText(start.error)}
        </p>
      ) : null}
      <Button type="submit" disabled={!ready}>
        {t("library.skills.start")}
      </Button>
    </form>
  );
}
