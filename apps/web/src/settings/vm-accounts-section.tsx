import type { VmAccount } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { AddVmAccountDialog } from "./add-vm-account.tsx";
import { errorText } from "./errors.ts";
import { RowIcon, Section } from "./section.tsx";
import { VmHoursCard } from "./vm-hours-card.tsx";
import { useDeleteVmAccount, useVmAccounts } from "./vm-queries.ts";
import { VmSleepField } from "./vm-sleep-field.tsx";

const cloudPath = "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z";

export function VmKindIcon({ kind }: { kind: VmAccount["kind"] }) {
  return (
    <span className="inline-flex size-7 flex-none items-center justify-center rounded-sm bg-raised">
      <RowIcon>
        {kind === "boat" ? (
          <path d={cloudPath} />
        ) : (
          <>
            <rect x="3" y="4" width="18" height="6" rx="2" />
            <rect x="3" y="14" width="18" height="6" rx="2" />
            <path d="M7 7h.01M7 17h.01" />
          </>
        )}
      </RowIcon>
    </span>
  );
}

function AccountRow({
  workspaceId,
  account,
  onDelete,
}: {
  workspaceId: string;
  account: VmAccount;
  onDelete: () => void;
}) {
  const { t } = useTranslation("settings");
  const defaults = [account.region, account.size].filter(
    (value): value is string => value !== null,
  );
  return (
    <div className="row flex min-h-14 items-center gap-3 px-3">
      <VmKindIcon kind={account.kind} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{account.name}</span>
        <span className="t3 mono truncate text-xs">
          {[t(`vm.kinds.${account.kind}`), ...defaults].join(" · ")}
        </span>
      </span>
      {account.kind === "boat" ? null : (
        <VmSleepField workspaceId={workspaceId} account={account} />
      )}
      <Button size="sm" variant="ghost" onClick={onDelete}>
        {t("vm.delete")}
      </Button>
    </div>
  );
}

/** The workspace's accounts at VM providers, for its owners (« Machines » of the board). */
export function VmAccountsSection({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const accounts = useVmAccounts(workspaceId);
  const remove = useDeleteVmAccount(workspaceId);
  const [adding, setAdding] = useState(false);
  if (accounts.data === null) return null;
  const list = accounts.data ?? [];
  return (
    <Section
      title={t("vm.title")}
      action={
        <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
          {t("vm.add")}
        </Button>
      }
    >
      {accounts.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(accounts.error)}
        </p>
      ) : null}
      {accounts.isSuccess && list.length === 0 ? (
        <p className="t3 text-sm">{t("vm.empty")}</p>
      ) : null}
      {list.length === 0 ? null : (
        <div className="card px-1 py-2">
          {list.map((account) => (
            <AccountRow
              key={account.id}
              workspaceId={workspaceId}
              account={account}
              onDelete={() => remove.mutate(account.id)}
            />
          ))}
        </div>
      )}
      {list.length === 0 ? null : <VmHoursCard workspaceId={workspaceId} />}
      {remove.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(remove.error)}
        </p>
      ) : null}
      {adding ? (
        <AddVmAccountDialog
          workspaceId={workspaceId}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Section>
  );
}
