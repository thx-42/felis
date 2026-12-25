import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Box } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { Button } from "../ui/button.tsx";
import { Face } from "./faces.tsx";
import { setMainAgentId } from "./main-agent.ts";
import { useMainAgent } from "./use-main-agent.ts";

/** Which agent sits in the middle of the phone's bar, on this device. */
export function MainAgentRow() {
  const { t } = useTranslation("settings");
  const [open, setOpen] = useState(false);
  const agents = useAgents().data?.agents ?? [];
  const main = useMainAgent()?.agent;
  if (main === undefined) return null;
  return (
    <>
      <Box title={t("profile.mainAgent")}>
        <Row
          lead={<Face who={main} size={36} />}
          title={main.name}
          text={t("profile.mainAgentHint")}
          aside={
            <Button size="sm" onClick={() => setOpen(true)}>
              {t("profile.change")}
            </Button>
          }
        />
      </Box>
      {open ? (
        <Sheet title={t("profile.mainAgent")} onClose={() => setOpen(false)}>
          <p className="m-shp">{t("profile.mainAgentHow")}</p>
          <Box>
            {agents.map((agent) => (
              <RowButton
                key={agent.id}
                lead={<Face who={agent} size={40} />}
                title={agent.name}
                text={agent.title || undefined}
                strong
                chevron={false}
                aside={
                  agent.id === main.id ? (
                    <span className="text-accent">
                      <Icon name="ok" />
                    </span>
                  ) : null
                }
                onClick={() => {
                  setMainAgentId(agent.id);
                  setOpen(false);
                }}
              />
            ))}
          </Box>
        </Sheet>
      ) : null}
    </>
  );
}
