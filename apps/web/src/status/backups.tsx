import {
  type BackupState,
  backupStateSchema,
  backupTicketSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { PasswordInput } from "../auth/password-fields.tsx";
import { Box } from "../kit/bits.tsx";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { ApiError, api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";

const backupsPath = "/api/instance/backups";
const backupsKey = ["instance-backups"];

/** Null for whoever does not run the instance: the section is not shown. */
function useBackups() {
  return useQuery({
    queryKey: backupsKey,
    queryFn: async (): Promise<BackupState | null> => {
      try {
        return await api(backupsPath, backupStateSchema);
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) return null;
        throw error;
      }
    },
  });
}

function useKeepDays() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (keepDays: BackupState["keepDays"]) =>
      api(`${backupsPath}/settings`, backupStateSchema, { body: { keepDays } }),
    onSuccess: (state) => queryClient.setQueryData(backupsKey, state),
  });
}

/** Asks who it is and for a passphrase, then downloads the encrypted file. */
function ExportSheet({
  twoFactor,
  onClose,
}: {
  twoFactor: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("status");
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const prepare = useMutation({
    mutationFn: () =>
      api(`${backupsPath}/export`, backupTicketSchema, {
        body: { password, passphrase, ...(twoFactor && { code }) },
      }),
    onSuccess: ({ ticket }) => {
      void queryClient.invalidateQueries({ queryKey: backupsKey });
      window.location.assign(
        `${backupsPath}/export/${encodeURIComponent(ticket)}`,
      );
      onClose();
    },
  });
  const ready =
    password !== "" &&
    passphrase.length >= 12 &&
    (!twoFactor || code.trim() !== "");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    prepare.mutate();
  };
  return (
    <Sheet title={t("backups.export")} onClose={onClose}>
      <form className="m-form" onSubmit={submit}>
        <p className="m-guard">{t("backups.what")}</p>
        <PasswordInput
          id="export-passphrase"
          label={t("backups.passphrase")}
          value={passphrase}
          onChange={setPassphrase}
          autoComplete="new-password"
        />
        <p className="m-guard">{t("backups.passphraseHint")}</p>
        <PasswordInput
          id="export-password"
          label={t("backups.password")}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        {twoFactor ? (
          <label htmlFor="export-code" className="m-field">
            <span className="m-lb">{t("backups.code")}</span>
            <input
              id="export-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              inputMode="numeric"
              className="m-fld"
            />
          </label>
        ) : null}
        {prepare.error ? (
          <p role="alert" className="m-err">
            {errorText(prepare.error)}
          </p>
        ) : null}
        <button
          type="submit"
          className="m-bt m-go"
          disabled={!ready || prepare.isPending}
        >
          {t(prepare.isPending ? "backups.preparing" : "backups.go")}
        </button>
      </form>
    </Sheet>
  );
}

/** The nightly copies of the instance, for its administrator. */
export function Backups() {
  const { t, i18n } = useTranslation("status");
  const { data: state } = useBackups();
  const keep = useKeepDays();
  const [exporting, setExporting] = useState(false);
  if (!state) return null;
  const { lastAt, failedAt } = state;
  const last =
    lastAt === null
      ? t("backups.none")
      : new Intl.DateTimeFormat(i18n.language, {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(lastAt));
  return (
    <>
      <Box title={t("backups.title")}>
        <Row
          title={t("backups.last")}
          text={
            failedAt !== null
              ? t("backups.failed")
              : t(lastAt === null ? "backups.soon" : "backups.checked")
          }
          aside={<span className="m-val">{last}</span>}
        />
        <Row
          title={t("backups.keep")}
          aside={
            <Segmented
              label={t("backups.keep")}
              value={String(state.keepDays)}
              options={[
                { id: "7", label: t("backups.days", { count: 7 }) },
                { id: "30", label: t("backups.days", { count: 30 }) },
              ]}
              onChange={(days) => keep.mutate(days === "30" ? 30 : 7)}
            />
          }
        />
        <Row
          title={t("backups.export")}
          aside={
            <button
              type="button"
              className="m-bt m-sm"
              onClick={() => setExporting(true)}
            >
              {t("backups.open")}
            </button>
          }
        />
      </Box>
      {keep.error ? (
        <p role="alert" className="m-err">
          {errorText(keep.error)}
        </p>
      ) : null}
      {exporting ? (
        <ExportSheet
          twoFactor={state.twoFactor}
          onClose={() => setExporting(false)}
        />
      ) : null}
    </>
  );
}
