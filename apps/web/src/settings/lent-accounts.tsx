import { type Provider, providerSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { api, apiVoid } from "../lib/api.ts";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { useProviders } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";

const path = (workspaceId: string, id: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(id)}`;

function useLoans(workspaceId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["providers", workspaceId] });
  const lend = useMutation({
    mutationFn: (providerId: string) =>
      api(path(workspaceId, "lend"), providerSchema, {
        // Alone by default: sharing a subscription is a choice one makes.
        body: { providerId, ownerOnly: true },
      }),
    onSuccess: refresh,
  });
  const restrict = useMutation({
    mutationFn: (input: { id: string; ownerOnly: boolean }) =>
      api(path(workspaceId, input.id), providerSchema, {
        method: "PATCH",
        body: { ownerOnly: input.ownerOnly },
      }),
    onSuccess: refresh,
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => apiVoid(path(workspaceId, id)),
    onSuccess: refresh,
  });
  const error = lend.error ?? restrict.error ?? withdraw.error;
  return { lend, restrict, withdraw, error };
}

function Account({
  provider,
  detail,
  children,
}: {
  provider: Provider;
  detail: string;
  children: ReactNode;
}) {
  const { brand, label } = providerBrand(provider.preset);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-panel p-3">
      <span
        aria-hidden="true"
        className="mono grid size-9 flex-none place-items-center rounded-[9px] bg-raised text-base"
      >
        {brand === null ? "{}" : <BrandLogo brand={brand} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{label}</span>
        <span className="t3 block text-xs">{detail}</span>
      </span>
      {children}
    </li>
  );
}

/**
 * The personal accounts of a workspace: those lent to it, and one's own that
 * could be. Nothing shows in one's own space.
 */
export function LentAccounts({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const space = useSpace();
  const lent = (useProviders(workspaceId).data ?? []).flatMap((provider) =>
    provider.lent ? [{ provider, loan: provider.lent }] : [],
  );
  const own = useProviders(space?.id ?? "", space !== undefined).data ?? [];
  const { lend, restrict, withdraw, error } = useLoans(workspaceId);
  const offered = own.filter(
    (account) => !lent.some(({ loan }) => loan.sourceId === account.id),
  );
  if (space?.id === workspaceId || lent.length + offered.length === 0) {
    return null;
  }
  return (
    <section className="flex flex-col gap-2">
      <h3 className="eyebrow">{t("loans.title")}</h3>
      <ul className="flex flex-col gap-2">
        {lent.map(({ provider, loan }) => (
          <Account
            key={provider.id}
            provider={provider}
            detail={t(
              loan.mine
                ? loan.ownerOnly
                  ? "loans.mineAlone"
                  : "loans.mineShared"
                : loan.ownerOnly
                  ? "loans.theirsAlone"
                  : "loans.theirsShared",
              { name: loan.ownerName },
            )}
          >
            {loan.mine ? (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={loan.ownerOnly}
                  onChange={(event) =>
                    restrict.mutate({
                      id: provider.id,
                      ownerOnly: event.target.checked,
                    })
                  }
                  className="accent-accent"
                />
                {t("loans.onlyMe")}
              </label>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => withdraw.mutate(provider.id)}
            >
              {t("loans.withdraw")}
            </Button>
          </Account>
        ))}
        {offered.map((account) => (
          <Account
            key={account.id}
            provider={account}
            detail={t("loans.offered")}
          >
            <Button size="sm" onClick={() => lend.mutate(account.id)}>
              {t("loans.use")}
            </Button>
          </Account>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </section>
  );
}
