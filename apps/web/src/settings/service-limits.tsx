import type { Provider, QuotaWindow } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useLimits } from "../panel/queries.ts";
import { QuotaBar } from "./quota-bar.tsx";

/** A window the service itself reports, with its name. */
export type NamedWindow = QuotaWindow & { label?: string | undefined };

/** OpenCode Go reports its own 5-hour, weekly and monthly limits (https://opencode.ai/docs/go/). */
export function hasServiceLimits(provider: Provider): boolean {
  return provider.preset === "opencode-go";
}

/** The service's own windows for an account, or null while unknown or unavailable. */
export function useServiceWindows(provider: Provider): NamedWindow[] | null {
  const { t } = useTranslation("panel");
  const asks = hasServiceLimits(provider);
  const limits = useLimits(asks);
  if (!asks) return null;
  const id = provider.lent?.sourceId ?? provider.id;
  const account = limits.data?.accounts.find((entry) => entry.id === id);
  if (account === undefined || account.unavailable) return null;
  return account.windows
    .filter((window) => window.period !== "cap")
    .map((window) => ({
      usedPercent: window.usedPercent,
      windowMinutes: null,
      resetsAt: window.resetsAt,
      label: t(`period.${window.period}`),
    }));
}

export function ServiceLimits({ windows }: { windows: NamedWindow[] }) {
  return (
    <div className="relative flex flex-col gap-3">
      {windows.map((window) => (
        <QuotaBar key={window.label} window={window} label={window.label} />
      ))}
    </div>
  );
}
