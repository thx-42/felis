import type { PanelNeed } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { toolView } from "../chat/tool-view.ts";
import { RoleApprovalCard } from "../dms/role-approval-card.tsx";
import { Button } from "../ui/button.tsx";
import { since } from "./clock.ts";
import { Face } from "./face.tsx";
import { openThread } from "./open.ts";
import { useDecide } from "./queries.ts";

type Approval = Extract<PanelNeed, { kind: "approval" }>;
type Question = Extract<PanelNeed, { kind: "question" }>;

function ApprovalNeed({ need }: { need: Approval }) {
  const { t } = useTranslation(["panel", "chat"]);
  const decide = useDecide();
  const view = toolView(need.call);
  const doubt = need.call.guard ?? need.call.confirmation;
  const answer = (decision: "allow" | "deny") =>
    decide.mutate({ need, decision });
  return (
    <div className="panel-approval">
      <div className="panel-line">
        <Face agent={need.agent} />
        <div className="panel-text">
          <b>{t("approval", { name: need.agent.name })}</b>
          <span>{view.name}</span>
        </div>
        <span className="panel-when">{since(need.at)}</span>
      </div>
      {/* Whole, scrolled if long: nothing is allowed half read. */}
      <pre className="panel-detail">{need.call.summary}</pre>
      {doubt ? <p className="panel-doubt">{doubt}</p> : null}
      {decide.error ? (
        <p className="panel-error" role="alert">
          {decide.error.message}
        </p>
      ) : null}
      <div className="panel-actions">
        <Button
          variant={need.call.guard === undefined ? "secondary" : "primary"}
          size="sm"
          disabled={decide.isPending}
          onClick={() => answer("deny")}
        >
          {t("deny")}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => openThread(need)}>
          {t("see")}
        </Button>
        <Button
          variant={need.call.guard === undefined ? "accent" : "secondary"}
          size="sm"
          disabled={decide.isPending}
          onClick={() => answer("allow")}
        >
          {need.call.guard === undefined
            ? t("allow")
            : t("chat:approval.anyway")}
        </Button>
      </div>
    </div>
  );
}

function QuestionNeed({ need }: { need: Question }) {
  const { t } = useTranslation(["panel", "chat"]);
  return (
    <div className="row panel-row">
      <Face agent={need.agent} />
      <div className="panel-text">
        <b>{t("question", { name: need.agent.name })}</b>
        <span title={need.question}>{need.question}</span>
      </div>
      <Button variant="secondary" size="sm" onClick={() => openThread(need)}>
        {t("answer")}
      </Button>
    </div>
  );
}

export function Needs({ needs }: { needs: PanelNeed[] }) {
  const { t } = useTranslation(["panel", "chat"]);
  if (needs.length === 0) return null;
  return (
    <section>
      <h2 className="panel-heading">
        {t("forYou")} <span>{needs.length}</span>
      </h2>
      {needs.map((need) => {
        if (need.kind === "approval" && need.call.role) {
          return (
            <RoleApprovalCard
              key={need.call.id}
              need={need}
              className="mx-2.5 my-1.5"
            />
          );
        }
        return need.kind === "approval" ? (
          <ApprovalNeed key={need.call.id} need={need} />
        ) : (
          <QuestionNeed key={need.runId} need={need} />
        );
      })}
    </section>
  );
}
