import {
  type GatewayGroupPolicy,
  gatewayGroupPolicies,
  type SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { Box, IconTile } from "../../kit/bits.tsx";
import { Row } from "../../kit/row.tsx";
import { cn } from "../../lib/cn.ts";
import { Button } from "../../ui/button.tsx";
import { Select } from "../../ui/select.tsx";

export function IdentityFields({
  agents,
  agentId,
  setAgentId,
  dirty,
  saved,
  saving,
  onSave,
}: {
  agents: readonly SidebarMember[];
  agentId: string;
  setAgentId: (value: string) => void;
  dirty: boolean;
  saved: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <Box>
      <Row
        title={t("detail.agentLabel")}
        text={t("detail.agentHint")}
        aside={
          <Select
            className="m-stsel"
            label={t("detail.agentLabel")}
            value={agentId}
            options={agents.map((agent) => ({
              id: agent.id,
              label: agent.displayName,
              icon: <MemberAvatar member={agent} size={22} />,
            }))}
            onChange={setAgentId}
          />
        }
      />
      {dirty ? (
        <div className="m-flx justify-end pb-[13px]">
          <Button size="sm" variant="accent" disabled={saving} onClick={onSave}>
            {t("detail.save")}
          </Button>
        </div>
      ) : saved ? (
        <p role="status" className="m-none text-ok">
          {t("detail.saved")}
        </p>
      ) : null}
    </Box>
  );
}

export function GroupPolicyField({
  value,
  disabled,
  onChange,
}: {
  value: GatewayGroupPolicy;
  disabled: boolean;
  onChange: (policy: GatewayGroupPolicy) => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <Box title={t("detail.groupsLabel")}>
      {gatewayGroupPolicies.map((policy) => (
        <label key={policy} className="m-row m-pick">
          <input
            type="radio"
            name="group-policy"
            className="sr-only"
            checked={value === policy}
            disabled={disabled}
            onChange={() => onChange(policy)}
          />
          <span className="m-tx">{t(`detail.groups.${policy}`)}</span>
          <i
            aria-hidden="true"
            className={cn("m-dotpick", value === policy && "m-on")}
          />
        </label>
      ))}
    </Box>
  );
}

export function AgentBetaNote({ owner }: { owner: string }) {
  const { t } = useTranslation("gateway");
  return (
    <Box>
      <Row
        lead={<IconTile name="lock" />}
        title={t("detail.whatsappAgentNoteTitle")}
        text={t("detail.whatsappAgentNote", { owner })}
      />
    </Box>
  );
}
