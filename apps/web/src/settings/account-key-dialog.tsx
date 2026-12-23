import { providerTestSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { MenuEntry } from "../app-views/menu.tsx";
import { api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import type { AccountDialogProps } from "./account-dialog.tsx";
import {
  AccountAside,
  AccountDialogFrame,
  DangerButton,
  LimitsSection,
  monthTokensText,
} from "./account-dialog-parts.tsx";
import { providerHeading } from "./account-model.ts";
import { errorText } from "./errors.ts";
import { MoreMenu } from "./provider-row-parts.tsx";
import { hasServiceLimits, useServiceWindows } from "./service-limits.tsx";
import { useRemoveProvider } from "./subscription-queries.ts";

function useKeyTest(providerId: string) {
  const { t } = useTranslation("settings");
  const [message, setMessage] = useState<string>();
  const test = useMutation({
    mutationFn: () =>
      api(
        `/api/providers/${encodeURIComponent(providerId)}/test`,
        providerTestSchema,
        { method: "POST", body: {} },
      ),
    onSuccess: (result) =>
      setMessage(
        t("providerCard.modelsAvailable", { count: result.models.length }),
      ),
    onError: (error) => setMessage(errorText(error)),
  });
  return { test, message };
}

function useRemoveKey(
  workspaceId: string,
  providerId: string,
  label: string,
  onClose: () => void,
) {
  const { t } = useTranslation("settings");
  const remove = useRemoveProvider(workspaceId, providerId);
  const [failure, setFailure] = useState<unknown>();
  const removeKey = () => {
    const question = t("providerCard.removeConfirm", {
      name: label,
      what: t("providerCard.removeWhatKey"),
    });
    if (window.confirm(question))
      void remove
        .mutateAsync()
        .then(onClose)
        .catch((error: unknown) => setFailure(error));
  };
  return { removeKey, failure };
}

function KeyMain({
  workspaceId,
  row,
  canEdit,
  message,
  failure,
  onClose,
}: {
  workspaceId: string;
  row: AccountDialogProps["row"];
  canEdit: boolean;
  message: string | undefined;
  failure: unknown;
  onClose: () => void;
}) {
  return (
    <>
      {message === undefined ? null : (
        <p role="status" className="t3 text-xs">
          {message}
        </p>
      )}
      {failure === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {errorText(failure)}
        </p>
      )}
      <LimitsSection
        workspaceId={workspaceId}
        usage={row.usage}
        subscription={hasServiceLimits(row.provider)}
        canEdit={canEdit}
        onDone={onClose}
      />
    </>
  );
}

function KeyFooter({
  label,
  canEdit,
  onRemove,
  onTest,
  testing,
  pending,
  entries,
}: {
  label: string;
  canEdit: boolean;
  onRemove: () => void;
  onTest: () => void;
  testing: boolean;
  pending: boolean;
  entries: MenuEntry[];
}) {
  const { t } = useTranslation("settings");
  return (
    <>
      {canEdit ? (
        <DangerButton label={t("providerCard.delete")} onClick={onRemove} />
      ) : null}
      <span className="flex-1" />
      <Button size="sm" disabled={pending} onClick={onTest}>
        {testing ? t("providerCard.testing") : t("providerCard.test")}
      </Button>
      <MoreMenu name={label} entries={entries} />
    </>
  );
}

function keyEntries(
  test: ReturnType<typeof useKeyTest>["test"],
  canEdit: boolean,
  removeKey: () => void,
  t: ReturnType<typeof useTranslation<"settings">>["t"],
): MenuEntry[] {
  return [
    {
      label: test.isPending
        ? t("providerCard.testing")
        : t("providerCard.test"),
      disabled: test.isPending,
      onSelect: () => test.mutate(),
    },
    ...(canEdit
      ? [
          {
            label: t("providerCard.delete"),
            danger: true,
            onSelect: removeKey,
          },
        ]
      : []),
  ];
}

export function KeyDialog({
  workspaceId,
  row,
  canEdit,
  month,
  onClose,
}: AccountDialogProps) {
  const { t } = useTranslation("settings");
  const { provider } = row;
  const { label } = providerHeading(provider.preset, provider.name);
  const { test, message } = useKeyTest(provider.id);
  const windows = useServiceWindows(provider);
  const { removeKey, failure } = useRemoveKey(
    workspaceId,
    provider.id,
    label,
    onClose,
  );
  const entries = keyEntries(test, canEdit, removeKey, t);
  return (
    <AccountDialogFrame
      title={label}
      onClose={onClose}
      aside={
        <AccountAside
          provider={provider}
          kindLabel={t("providerCard.apiKey")}
          statusLabel={t("providerCard.connected")}
          dotTone=""
          tokens={monthTokensText(row, month)}
          cost={month.cost}
          paidPrice={null}
          quotas={windows ?? []}
          note={provider.apiKeyRef}
        />
      }
      main={
        <KeyMain
          workspaceId={workspaceId}
          row={row}
          canEdit={canEdit}
          message={message}
          failure={failure}
          onClose={onClose}
        />
      }
      footer={
        <KeyFooter
          label={label}
          canEdit={canEdit}
          onRemove={removeKey}
          onTest={() => test.mutate()}
          testing={test.isPending}
          pending={test.isPending}
          entries={entries}
        />
      }
    />
  );
}
