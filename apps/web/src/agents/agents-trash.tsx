import type { AgentChangeView } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { useAgentChanges, useAnswerChange } from "../org/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";

/** The agents deleted and not taken back, the last deletion of each. */
export function deletedAgents(
  changes: readonly AgentChangeView[],
): AgentChangeView[] {
  const seen = new Set<string>();
  return changes.filter((one) => {
    if (one.kind !== "retire" || one.agentId === null) return false;
    if (seen.has(one.agentId)) return false;
    seen.add(one.agentId);
    return one.status === "applied";
  });
}

/** What was deleted, and the way back: an agent keeps its memory and its cat. */
export function AgentsTrash({ workspaceId }: { workspaceId: string }) {
  const { t, i18n } = useTranslation("agents");
  const [open, setOpen] = useState(false);
  const gone = deletedAgents(useAgentChanges(workspaceId).data?.changes ?? []);
  const answer = useAnswerChange(workspaceId);
  const day = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
  });
  if (gone.length === 0 && !open) return null;
  return (
    <>
      <Box>
        <RowButton
          lead={<IconTile name="trash" />}
          title={t("trash.title")}
          text={t("trash.count", { count: gone.length })}
          onClick={() => setOpen(true)}
        />
      </Box>
      {open ? (
        <Sheet title={t("trash.title")} onClose={() => setOpen(false)}>
          <p className="m-hint2">{t("trash.hint")}</p>
          {gone.length === 0 ? (
            <p className="m-emp">{t("trash.empty")}</p>
          ) : (
            <Box>
              {gone.map((one) => (
                <Row
                  key={one.id}
                  lead={<Icon name="team" />}
                  title={one.name}
                  text={t("trash.deletedOn", {
                    date: day.format(new Date(one.createdAt)),
                  })}
                  aside={
                    <Button
                      size="sm"
                      disabled={answer.isPending}
                      onClick={() =>
                        answer.mutate({ id: one.id, answer: "undo" })
                      }
                    >
                      {t("trash.restore")}
                    </Button>
                  }
                />
              ))}
            </Box>
          )}
          {answer.error ? (
            <p role="alert" className="m-formerr">
              {errorText(answer.error)}
            </p>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}
