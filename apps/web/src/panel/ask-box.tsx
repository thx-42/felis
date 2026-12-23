import type { agentsSchema, z } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { isComposing } from "../lib/composing.ts";
import { Select } from "../ui/select.tsx";
import { DictateButton } from "../voice/dictate-button.tsx";
import { useDictation } from "../voice/use-dictation.ts";
import { Icon } from "./icons.tsx";
import { useAsk, usePanelAgents } from "./queries.ts";

type Agent = z.infer<typeof agentsSchema>["agents"][number];

const lastAskedKey = "felis.panel.agent";

/** The one asked last, else one's own agent, else the first. */
function chosen(agents: Agent[], id: string | null): Agent | undefined {
  return (
    agents.find((agent) => agent.id === id) ??
    agents.find((agent) => agent.personal) ??
    agents[0]
  );
}

function AgentPick({
  agents,
  agent,
  onPick,
}: {
  agents: Agent[];
  agent: Agent;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation("panel");
  return (
    <span className="panel-pick">
      <CatAvatar
        seed={agent.name}
        kind="agent"
        appearance={agent.appearance}
        size={18}
      />
      <Select
        label={t("pickAgent")}
        value={agent.id}
        options={agents.map((entry) => ({ id: entry.id, label: entry.name }))}
        onChange={onPick}
        className="panel-select"
      />
    </span>
  );
}

function useAskBox() {
  const agents = usePanelAgents().data?.agents ?? [];
  const [picked, setPicked] = useState(() =>
    localStorage.getItem(lastAskedKey),
  );
  const [text, setText] = useState("");
  const ask = useAsk();
  const agent = chosen(agents, picked);
  const send = (words: string) => {
    const bodyMd = words.trim();
    if (agent === undefined || bodyMd === "" || ask.isPending) return;
    ask.mutate({ agentId: agent.id, bodyMd }, { onSuccess: () => setText("") });
  };
  const pick = (id: string) => {
    localStorage.setItem(lastAskedKey, id);
    setPicked(id);
  };
  return { agents, agent, pick, text, setText, send, ask };
}

/** Ask an agent something without opening the window. */
export function AskBox() {
  const { t } = useTranslation("panel");
  const { agents, agent, pick, text, setText, send, ask } = useAskBox();
  const voice = useDictation((spoken) =>
    setText((before) => `${before} ${spoken}`.trim()),
  );
  if (agent === undefined) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(text);
  };
  return (
    <form className="panel-ask" onSubmit={submit}>
      <textarea
        rows={1}
        value={text}
        aria-label={t("ask", { name: agent.name })}
        placeholder={t("ask", { name: agent.name })}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key !== "Enter" || event.shiftKey) return;
          event.preventDefault();
          send(text);
        }}
      />
      <div className="panel-tools">
        <AgentPick agents={agents} agent={agent} onPick={pick} />
        <span className="flex-1" />
        {voice.available ? (
          <DictateButton
            state={voice.state}
            seconds={voice.seconds}
            onToggle={voice.toggle}
          />
        ) : null}
        <button
          type="submit"
          className="panel-send"
          aria-label={t("send")}
          disabled={text.trim() === "" || ask.isPending}
        >
          <Icon name="send" />
        </button>
      </div>
      {ask.error || voice.error ? (
        <p className="panel-error" role="alert">
          {ask.error?.message ?? voice.error}
        </p>
      ) : null}
    </form>
  );
}
