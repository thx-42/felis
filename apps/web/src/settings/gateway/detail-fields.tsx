import {
  type GatewayConnection,
  type GatewayGroupPolicy,
  gatewayGroupPolicies,
  type SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { cn } from "../../lib/cn.ts";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { Select } from "../../ui/select.tsx";
import { glyphs } from "./glyphs.ts";
import { networkName } from "./helpers.ts";

export function IdentityFields({
  connection,
  agents,
  name,
  setName,
  agentId,
  setAgentId,
  dirty,
  saved,
  saving,
  onSave,
}: {
  connection: GatewayConnection;
  agents: readonly SidebarMember[];
  name: string;
  setName: (value: string) => void;
  agentId: string;
  setAgentId: (value: string) => void;
  dirty: boolean;
  saved: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const { t } = useTranslation("gateway");
  return (
    <>
      <label className="field">
        <span className="label">{t("detail.nameLabel")}</span>
        <input
          className="input text-[15px]"
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <span className="t3 text-[13px]">
          {t("detail.nameHint", { network: networkName(connection.network) })}
        </span>
      </label>
      <div className="field">
        <span className="label">{t("detail.agentLabel")}</span>
        <Select
          label={t("detail.agentLabel")}
          value={agentId}
          options={agents.map((agent) => ({
            id: agent.id,
            label: agent.displayName,
            icon: <MemberAvatar member={agent} size={22} />,
          }))}
          onChange={setAgentId}
        />
        <span className="t3 text-[13px]">{t("detail.agentHint")}</span>
      </div>
      {dirty ? (
        <div>
          <Button
            size="sm"
            variant="accent"
            disabled={saving || name.trim() === ""}
            onClick={onSave}
          >
            {t("detail.save")}
          </Button>
        </div>
      ) : saved ? (
        <span role="status" className="text-[13px] text-ok">
          {t("detail.saved")}
        </span>
      ) : null}
    </>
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
    <div className="field">
      <span className="label">{t("detail.groupsLabel")}</span>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">{t("detail.groupsLabel")}</legend>
        <div className="seg flex max-md:hidden">
          {gatewayGroupPolicies.map((policy) => (
            <button
              key={policy}
              type="button"
              aria-pressed={value === policy}
              disabled={disabled}
              className={cn("flex-1 justify-center", value === policy && "on")}
              onClick={() => onChange(policy)}
            >
              {t(`detail.groups.${policy}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="md:hidden">
        <Select
          label={t("detail.groupsLabel")}
          value={value}
          disabled={disabled}
          options={gatewayGroupPolicies.map((policy) => ({
            id: policy,
            label: t(`detail.groups.${policy}`),
          }))}
          onChange={(id) => {
            const policy = gatewayGroupPolicies.find((one) => one === id);
            if (policy !== undefined) onChange(policy);
          }}
        />
      </div>
    </div>
  );
}

export function AgentBetaNote({ owner }: { owner: string }) {
  const { t } = useTranslation("gateway");
  return (
    <div className="flex items-start gap-3.5 rounded-2xl border border-line-2 bg-raised px-4 py-3.5">
      <LineIcon
        d={glyphs.lock}
        className="mt-0.5 size-5 flex-none text-ink-2"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <strong className="font-semibold">
          {t("detail.whatsappAgentNoteTitle")}
        </strong>
        <span className="text-[13px] text-ink-2">
          {t("detail.whatsappAgentNote", { owner })}
        </span>
      </span>
    </div>
  );
}
