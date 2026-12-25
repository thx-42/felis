import type { AgentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useProviders } from "../onboarding/queries.ts";
import { BrandLogo } from "./brand-logo.tsx";
import { ModelLabel } from "./model-label.tsx";
import { providerBrand } from "./provider-brand.ts";

/** The model with its logo, and the provider it goes through. */
export function ModelLine({ agent }: { agent: AgentSummary }) {
  const { t } = useTranslation("rooms");
  const provider = useProviders(agent.workspaceId).data?.find(
    (entry) => entry.name === agent.provider,
  );
  const brand = provider ? providerBrand(provider.preset) : undefined;
  return (
    <div className="flex flex-col gap-0.5">
      <ModelLabel model={agent.model} />
      <span className="inline-flex items-center gap-[5px] text-xs text-ink-3">
        {t("profileCard.via")}{" "}
        {brand?.brand ? <BrandLogo brand={brand.brand} /> : null}
        {brand?.label ?? agent.provider}
      </span>
    </div>
  );
}
