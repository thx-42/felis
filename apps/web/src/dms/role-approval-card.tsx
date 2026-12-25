import type { PanelNeed } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { useDecide } from "../panel/queries.ts";
import { Button } from "../ui/button.tsx";
import { NeedCard } from "./need-card.tsx";

type Approval = Extract<PanelNeed, { kind: "approval" }>;

function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? displayName;
}

/**
 * A role's ask waiting for those who decide it (D-298), on Today and in the
 * menu-bar panel: who asks, how answers count, and the two answers.
 */
export function RoleApprovalCard({ need }: { need: Approval }) {
  const { t } = useTranslation("panel");
  const decide = useDecide();
  const [noted, setNoted] = useState(false);
  const members = useSidebar(need.workspaceId).data?.members;
  const role = need.call.role;
  if (role === undefined) return null;
  const asker =
    role.askerMemberId === null
      ? undefined
      : members?.find((member) => member.id === role.askerMemberId);
  const name = asker ? firstName(asker.displayName) : t("roleApproval.someone");
  const vote = (decision: "allow" | "deny") =>
    decide.mutate(
      { need, decision },
      {
        onSuccess: () => {
          if (role.mode === "all") setNoted(true);
        },
      },
    );
  return (
    <NeedCard
      agent={need.agent}
      title={t("roleApproval.ask", { name, summary: need.call.summary })}
    >
      <p className="text-sm text-ink-3">
        {role.mode === "all"
          ? t("roleApproval.all", {
              yes: role.yes,
              total: role.deciders.length,
            })
          : t("roleApproval.first")}
      </p>
      {noted ? (
        <p className="text-sm text-ok">{t("roleApproval.noted")}</p>
      ) : (
        <>
          {decide.error ? (
            <p role="alert" className="text-sm text-danger">
              {decide.error.message}
            </p>
          ) : null}
          <div className="m-two">
            <Button
              size="key"
              variant="secondary"
              disabled={decide.isPending}
              onClick={() => vote("deny")}
            >
              {t("roleApproval.deny")}
            </Button>
            <Button
              size="key"
              variant="accent"
              disabled={decide.isPending}
              onClick={() => vote("allow")}
            >
              {t("roleApproval.allow")}
            </Button>
          </div>
        </>
      )}
    </NeedCard>
  );
}
