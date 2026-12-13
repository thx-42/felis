import type { AgentSummary } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { formatMemberSince } from "../lib/member-since.ts";
import { ModelLabel } from "../models/model-label.tsx";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";

const linkClass = "btn no-underline";
const fieldClass = "flex flex-col gap-0.5";
const termClass = "eyebrow";

function ProfileDetails({
  agent,
  workspaceName,
}: {
  agent: AgentSummary;
  workspaceName: string;
}) {
  const { t, i18n } = useTranslation("agents");
  return (
    <>
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="av av-cat av-xl">
          <CatAvatar
            seed={agent.handle}
            kind="agent"
            appearance={agent.appearance}
            size={64}
          />
        </span>
        <h2 className="h2">{agent.name}</h2>
        {agent.title === "" ? null : (
          <p className="t2 text-[13px]">{agent.title}</p>
        )}
        <p className="t3 mono text-xs">@{agent.handle}</p>
      </div>
      <p className="t2 text-sm">
        {agent.description === ""
          ? t("profilePanel.noDescription")
          : agent.description}
      </p>
      <dl className="flex flex-col gap-2 text-sm">
        <div className={fieldClass}>
          <dt className={termClass}>{t("profilePanel.model")}</dt>
          <dd>
            <ModelLabel model={agent.model} />
          </dd>
        </div>
        <div className={fieldClass}>
          <dt className={termClass}>{t("profilePanel.workspace")}</dt>
          <dd>{workspaceName}</dd>
        </div>
        {agent.memberSince === undefined ? null : (
          <div className={fieldClass}>
            <dt className={termClass}>{t("profilePanel.memberSince")}</dt>
            <dd>{formatMemberSince(agent.memberSince, i18n.language)}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

function PanelActions({
  agent,
  pending,
  onSendDm,
}: {
  agent: AgentSummary;
  pending: boolean;
  onSendDm: (agent: AgentSummary) => void;
}) {
  const { t } = useTranslation("agents");
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => onSendDm(agent)}
      >
        {t("list.dm")}
      </Button>
      <Link
        to="/agents/$agentId"
        params={{ agentId: agent.id }}
        className={linkClass}
      >
        {t("profilePanel.open")}
      </Link>
    </div>
  );
}

/** Who the chosen agent is, in the home's right column. */
export function AgentProfilePanel({
  agent,
  workspaceName,
  pending,
  onSendDm,
  onClose,
}: {
  agent: AgentSummary;
  workspaceName: string;
  pending: boolean;
  onSendDm: (agent: AgentSummary) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("agents");
  return (
    <section
      aria-label={t("profilePanel.label")}
      className="flex flex-col gap-4"
    >
      <ProfileBanner url={agent.bannerUrl ?? null} hue={agent.appearance.hue} />
      <button
        type="button"
        className="icon-btn self-end"
        aria-label={t("profilePanel.close")}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      <ProfileDetails agent={agent} workspaceName={workspaceName} />
      <PanelActions agent={agent} pending={pending} onSendDm={onSendDm} />
    </section>
  );
}
