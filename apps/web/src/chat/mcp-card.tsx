import { type ApplyMcpCard, type McpCard, mcpCardSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Streamdown } from "streamdown";
import { api } from "../lib/api.ts";
import { AgentChips } from "../settings/mcp/agent-chips.tsx";
import { CallbackUrl } from "../settings/mcp/catalog-guide.tsx";
import { useOfficials } from "../settings/mcp/catalog-queries.ts";
import { useMcpAccess, useReloadMcp } from "../settings/mcp/queries.ts";
import { Button } from "../ui/button.tsx";
import { ServiceLogo } from "../ui/service-logo.tsx";
import { CardError, CardPan } from "./card-pan.tsx";
import { markdownRehypePlugins } from "./markdown-plugins.ts";
import { McpCardFields } from "./mcp-card-fields.tsx";
import { McpCardServers } from "./mcp-card-servers.tsx";

type Props = {
  card: McpCard;
  workspaceId: string;
  messageId: string;
  /** The agent that proposes: ticked to receive the server. */
  agentMemberId: string;
};

function useAccept(workspaceId: string, messageId: string) {
  const reload = useReloadMcp(workspaceId);
  return useMutation({
    mutationFn: (body: ApplyMcpCard) =>
      api(
        `/api/messages/${encodeURIComponent(messageId)}/mcp-card`,
        mcpCardSchema,
        { body },
      ),
    onSettled: reload,
  });
}

/** What would be added, spelled out: a human accepts an address or a command. */
function Destination({ card }: { card: McpCard }) {
  const { t } = useTranslation("mcp");
  const config = card.server?.config;
  const text =
    config?.kind === "remote"
      ? t("card.remote", { url: config.url })
      : config?.kind === "local"
        ? t("card.local", {
            command: [config.command, ...config.args].join(" "),
          })
        : t("card.official");
  return <p className="mono text-[13px]!">{text}</p>;
}

function Proposal({ card, workspaceId, messageId, agentMemberId }: Props) {
  const { t } = useTranslation("mcp");
  const accept = useAccept(workspaceId, messageId);
  const officials = useOfficials(workspaceId);
  const agents = useMcpAccess(workspaceId);
  const [values, setValues] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState([agentMemberId]);
  // An entry already there asks nothing: accepting only lends it.
  const added = officials.data?.some(
    (entry) => entry.id === card.official && entry.added,
  );
  const fields = added ? [] : card.fields;
  const missing = fields.some((field) => !values[field.key]?.trim());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    accept.mutate({ values, agents: chosen });
  };
  return (
    <form onSubmit={submit}>
      <McpCardFields fields={fields} values={values} onChange={setValues} />
      {fields.some((field) => field.key === "clientId") ? (
        <CallbackUrl />
      ) : null}
      <p className="m-lb">{t("card.agents")}</p>
      <AgentChips
        server={card.title}
        agents={agents.data ?? []}
        local={card.server?.config.kind === "local"}
        given={(agent) => chosen.includes(agent.memberId)}
        onToggle={({ memberId }) =>
          setChosen((current) =>
            current.includes(memberId)
              ? current.filter((id) => id !== memberId)
              : [...current, memberId],
          )
        }
      />
      <CardError error={accept.error} />
      <Button
        type="submit"
        variant="accent"
        className="justify-self-start"
        disabled={accept.isPending || missing}
      >
        {accept.isPending ? t("card.adding") : t("card.accept")}
      </Button>
    </form>
  );
}

/** An MCP server an agent proposes, then how it stands once accepted. */
export function McpCardView(props: Props) {
  const { t } = useTranslation("mcp");
  const { card } = props;
  return (
    <CardPan
      lead={
        <ServiceLogo
          name={card.official ?? card.server?.name ?? ""}
          title={card.title}
        />
      }
      title={t("card.title", { title: card.title })}
      text={card.reason}
    >
      <Destination card={card} />
      {card.guide ? (
        <div className="streamdown min-w-0 text-[15px]">
          <Streamdown
            rehypePlugins={markdownRehypePlugins}
            mode="static"
            skipHtml
            components={{ img: () => null }}
          >
            {card.guide}
          </Streamdown>
        </div>
      ) : null}
      {card.applied ? (
        <McpCardServers
          workspaceId={props.workspaceId}
          messageId={props.messageId}
          names={card.applied}
        />
      ) : (
        <Proposal {...props} />
      )}
    </CardPan>
  );
}
