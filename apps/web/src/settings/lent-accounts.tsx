import { type Provider, providerSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { api, apiVoid } from "../lib/api.ts";
import { useProviders } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { Button } from "../ui/button.tsx";
import { providerHeading } from "./account-model.ts";
import { errorText } from "./errors.ts";
import { ProviderBadge } from "./kit.tsx";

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

function LoanLine({
  provider,
  detail,
  children,
}: {
  provider: Provider;
  detail: string;
  children: ReactNode;
}) {
  const { label, custom } = providerHeading(provider.preset, provider.name);
  return (
    <Row
      lead={<ProviderBadge preset={provider.preset} />}
      title={custom === null ? label : `${label} · ${custom}`}
      text={detail}
      aside={children}
    />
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
    <>
      <Box title={t("loans.title")}>
        {lent.map(({ provider, loan }) => (
          <LoanLine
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
              <span className="m-flx m-val">
                {t("loans.onlyMe")}
                <Switch
                  label={t("loans.onlyMe")}
                  checked={loan.ownerOnly}
                  onChange={(ownerOnly) =>
                    restrict.mutate({ id: provider.id, ownerOnly })
                  }
                />
              </span>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => withdraw.mutate(provider.id)}
            >
              {t("loans.withdraw")}
            </Button>
          </LoanLine>
        ))}
        {offered.map((account) => (
          <LoanLine
            key={account.id}
            provider={account}
            detail={t("loans.offered")}
          >
            <Button size="sm" onClick={() => lend.mutate(account.id)}>
              {t("loans.use")}
            </Button>
          </LoanLine>
        ))}
      </Box>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
    </>
  );
}
