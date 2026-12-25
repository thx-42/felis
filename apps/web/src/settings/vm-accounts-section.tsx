import type { VmAccount, VmProviderKind } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Fold } from "../kit/fold.tsx";
import { icons } from "../manage/icons.ts";
import { Button } from "../ui/button.tsx";
import { AddVmAccountDialog } from "./add-vm-account.tsx";
import { errorText } from "./errors.ts";
import { AddTile, Badge, cardGrid, EmptyState, GroupHead } from "./kit.tsx";
import { RowIcon } from "./section.tsx";
import { VmHoursCard } from "./vm-hours-card.tsx";
import { useDeleteVmAccount, useVmAccounts } from "./vm-queries.ts";
import { VmSleepField } from "./vm-sleep-field.tsx";

const cloudPath = "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z";

export function VmKindIcon({
  kind,
  bare = false,
}: {
  kind: VmAccount["kind"];
  bare?: boolean;
}) {
  const icon = (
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
  );
  if (bare) return icon;
  return (
    <span className="inline-flex size-7 flex-none items-center justify-center rounded-sm bg-raised">
      {icon}
    </span>
  );
}

function AccountCard({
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
    <Fold
      lead={
        <Badge>
          <VmKindIcon kind={account.kind} bare />
        </Badge>
      }
      title={account.name}
      text={[t(`vm.kinds.${account.kind}`), ...defaults].join(" · ")}
    >
      <div className="m-flx mt-[13px] justify-end">
        {account.kind === "boat" ? null : (
          <VmSleepField workspaceId={workspaceId} account={account} />
        )}
        <Button
          size="sm"
          variant="danger"
          className="ml-auto"
          onClick={onDelete}
        >
          {t("vm.delete")}
        </Button>
      </div>
    </Fold>
  );
}

/** The workspace's accounts at VM providers, for its owners (« Machines » of the board). */
export function VmAccountsSection({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const accounts = useVmAccounts(workspaceId);
  const remove = useDeleteVmAccount(workspaceId);
  const [adding, setAdding] = useState<VmProviderKind | null>(null);
  if (accounts.data === null) return null;
  const list = accounts.data ?? [];
  const kinds: VmProviderKind[] = ["boat", "hetzner", "digitalocean"];
  return (
    <>
      {accounts.isError ? (
        <p role="alert" className="m-err">
          {errorText(accounts.error)}
        </p>
      ) : null}
      {accounts.isSuccess && list.length === 0 ? (
        <EmptyState icon={icons.machines} text={t("vm.empty")} />
      ) : null}
      {list.length === 0 ? null : (
        <div className={cardGrid}>
          {list.map((account) => (
            <AccountCard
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
        <p role="alert" className="m-err">
          {errorText(remove.error)}
        </p>
      ) : null}
      <section>
        <GroupHead title={t("vm.add")} />
        <div className="m-box">
          {kinds.map((kind) => (
            <AddTile
              key={kind}
              face={
                <Badge>
                  <VmKindIcon kind={kind} bare />
                </Badge>
              }
              title={t(`vm.kinds.${kind}`)}
              hint={t(`vm.addHints.${kind}`)}
              onAdd={() => setAdding(kind)}
            />
          ))}
        </div>
      </section>
      {adding === null ? null : (
        <AddVmAccountDialog
          key={adding}
          workspaceId={workspaceId}
          initialKind={adding}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}
