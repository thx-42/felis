import { instructionVersionsSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";

function Versions({
  agentId,
  onPick,
}: {
  agentId: string;
  onPick: (body: string) => void;
}) {
  const { t, i18n } = useTranslation(["agents", "common"]);
  const query = useQuery({
    queryKey: ["agent-instructions", agentId],
    queryFn: () =>
      api(
        `/api/agents/${encodeURIComponent(agentId)}/instructions`,
        instructionVersionsSchema,
      ),
    staleTime: 0,
  });
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "long",
    timeStyle: "short",
  });
  if (query.error) {
    return (
      <p role="alert" className="m-err">
        {errorText(query.error)}
      </p>
    );
  }
  if (!query.data?.versions.length) {
    return (
      <p className="m-hint2">
        {t(query.data ? "instructions.noVersions" : "common:loading")}
      </p>
    );
  }
  return (
    <Box>
      {query.data.versions.map((version) => (
        <Row
          key={version.replacedAt}
          title={t("instructions.until", {
            date: date.format(new Date(version.replacedAt)),
          })}
          text={<span className="line-clamp-2">{version.body}</span>}
          aside={
            <button
              type="button"
              className="m-bt m-sm"
              onClick={() => onPick(version.body)}
            >
              {t("instructions.restore")}
            </button>
          }
        />
      ))}
    </Box>
  );
}

/** What the agent was told before; taking one back still waits to be saved. */
export function InstructionHistory(props: {
  agentId: string;
  onPick: (body: string) => void;
}) {
  const { t } = useTranslation("agents");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Box>
        <RowButton
          title={t("instructions.versions")}
          text={t("instructions.versionsHint")}
          onClick={() => setOpen(true)}
        />
      </Box>
      {open ? (
        <Sheet
          title={t("instructions.versions")}
          onClose={() => setOpen(false)}
        >
          <Versions
            agentId={props.agentId}
            onPick={(body) => {
              props.onPick(body);
              setOpen(false);
            }}
          />
        </Sheet>
      ) : null}
    </>
  );
}
