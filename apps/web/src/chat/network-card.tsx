import {
  type ApplyLocalNetworkCard,
  type LocalNetworkCard,
  localNetworkCardSchema,
  type WorkspaceComputer,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useWorkspaceComputers } from "../computer/queries.ts";
import { computerName } from "../computer/seat-state.ts";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Card, CardTitle } from "../ui/card.tsx";

type Props = {
  card: LocalNetworkCard;
  workspaceId: string;
  messageId: string;
  agentId: string | undefined;
  agentName: string;
};

function useAllow(messageId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplyLocalNetworkCard) =>
      api(
        `/api/messages/${encodeURIComponent(messageId)}/network-card`,
        localNetworkCardSchema,
        { body },
      ),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["computer"] }),
        queryClient.invalidateQueries({ queryKey: ["thread"] }),
      ]),
  });
}

function Status({ children }: { children: string }) {
  return (
    <p role="status" className="t3 mt-1 text-sm">
      {children}
    </p>
  );
}

function Offer({
  card,
  messageId,
  computers,
}: Pick<Props, "card" | "messageId"> & {
  computers: readonly WorkspaceComputer[];
}) {
  const { t } = useTranslation("computer");
  const allow = useAllow(messageId);
  const [only] = computers.length === 1 ? computers : [];
  if (allow.isSuccess) return <Status>{t("networkCard.done")}</Status>;
  return (
    <Card className="mt-2 flex max-w-xl flex-col gap-2.5 p-4 text-sm">
      <CardTitle className="font-semibold text-sm">
        {only
          ? t("networkCard.title", { name: computerName(only) })
          : t("networkCard.titleMany")}
      </CardTitle>
      {card.reason ? <p>{card.reason}</p> : null}
      <p className="t3 text-[13px]">{t("networkCard.risk")}</p>
      {allow.error ? (
        <p role="alert" className="text-danger">
          {errorText(allow.error)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {computers.map((computer) => (
          <Button
            key={computer.id}
            size="sm"
            disabled={allow.isPending}
            onClick={() => allow.mutate({ computerId: computer.id })}
          >
            {only
              ? t("networkCard.allow")
              : t("networkCard.allowOn", { name: computerName(computer) })}
          </Button>
        ))}
      </div>
    </Card>
  );
}

/** An agent asks for its computer to reach the local network (D-396). */
export function NetworkCardView(props: Props) {
  const { t } = useTranslation("computer");
  const { card, agentId } = props;
  const list = useWorkspaceComputers(props.workspaceId).data;
  if (card.applied) return <Status>{t("networkCard.done")}</Status>;
  if (list === undefined) return null;
  const its = list.computers.filter((computer) =>
    computer.agents.some((agent) => agent.agentId === agentId),
  );
  if (its.length === 0) {
    return <Status>{t("networkCard.none", { agent: props.agentName })}</Status>;
  }
  const cut = its.filter((computer) => !computer.localNetwork);
  if (cut.length === 0) return <Status>{t("networkCard.already")}</Status>;
  return <Offer card={card} messageId={props.messageId} computers={cut} />;
}
