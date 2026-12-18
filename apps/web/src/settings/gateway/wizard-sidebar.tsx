import type {
  GatewayConnection,
  GatewayNetwork,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { Input } from "../../ui/input.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { Select } from "../../ui/select.tsx";
import { glyphs } from "./glyphs.ts";
import { networkName } from "./helpers.ts";
import { NetworkBadge } from "./network-badge.tsx";
import type { WizardForm, WizardPatch } from "./types.ts";

export function WizardSidebar({
  network,
  reconnect,
  form,
  patch,
  agents,
  sameNetworkCount,
  needs,
}: {
  network: GatewayNetwork;
  reconnect: GatewayConnection | undefined;
  form: WizardForm;
  patch: WizardPatch;
  agents: readonly SidebarMember[];
  sameNetworkCount: number;
  needs: readonly string[];
}) {
  const { t } = useTranslation("gateway");
  return (
    <aside className="relative flex flex-col gap-4 border-line border-b bg-bg px-4.5 py-5 md:min-h-0 md:gap-[18px] md:overflow-hidden md:border-r md:border-b-0 md:px-[18px] md:py-6">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <span className="fade fade-corner size-80 opacity-15 [--fade:var(--accent)] [-webkit-mask-size:100%_100%] [mask-size:100%_100%]" />
      </span>
      <div className="relative flex items-center gap-3">
        <NetworkBadge network={network} size={40} />
        <span className="flex flex-col">
          <span className="eyebrow">
            {reconnect ? t("wizard.reconnectTitle") : t("wizard.newTitle")}
          </span>
          <strong className="text-[17px] font-semibold tracking-[-0.01em]">
            {networkName(network)}
          </strong>
        </span>
      </div>
      <div className="relative">
        <div className="eyebrow mb-2">{t("wizard.youNeed")}</div>
        <ul className="flex list-none flex-col gap-2 p-0 text-[13px] text-ink-2">
          {needs.map((need) => (
            <li key={need} className="flex gap-2">
              <LineIcon
                d={glyphs.check}
                className="mt-0.5 size-3.5 flex-none text-ink-3"
              />
              <span>{need}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="relative mt-auto flex flex-col gap-3.5">
        {reconnect ? (
          <div className="field">
            <span className="label">{t("wizard.connectionLabel")}</span>
            <strong className="text-sm font-semibold">{reconnect.name}</strong>
          </div>
        ) : (
          <>
            <div className="field">
              <label className="label" htmlFor="gateway-wizard-name">
                {t("wizard.nameLabel")}
              </label>
              <Input
                id="gateway-wizard-name"
                maxLength={40}
                value={form.name}
                placeholder={
                  sameNetworkCount > 0
                    ? t("wizard.namePlaceholderNext")
                    : t("wizard.namePlaceholderFirst")
                }
                onChange={(event) => patch({ name: event.target.value })}
              />
            </div>
            <div className="field">
              <span className="label">{t("wizard.agentLabel")}</span>
              <Select
                label={t("wizard.agentLabel")}
                value={form.agentMemberId}
                options={agents.map((agent) => ({
                  id: agent.id,
                  label: agent.displayName,
                  icon: <MemberAvatar member={agent} size={22} />,
                }))}
                onChange={(agentMemberId) => patch({ agentMemberId })}
              />
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
