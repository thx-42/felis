import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import {
  failedInstallStep,
  type InstallOutcome,
  type InstallStepState,
  installStepStates,
  sudoCommand,
} from "./add-machine-model.ts";
import { errorText } from "./errors.ts";
import { useInstallMachine } from "./machines-queries.ts";
import type { VmStepKey } from "./vm-model.ts";

function StepIcon({ state }: { state: InstallStepState }) {
  const { t } = useTranslation("settings");
  const label = t(`machines.install.state.${state}`);
  if (state === "pending") {
    return (
      <span
        role="img"
        aria-label={label}
        className="inline-flex size-5 flex-none items-center justify-center"
      >
        <i className="size-2 rounded-full shadow-[inset_0_0_0_1.5px_var(--ink-3)]" />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        "inline-flex size-5 flex-none items-center justify-center rounded-full",
        state === "done" ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger",
      )}
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path
          d={
            state === "done" ? "M5 12.5l4.5 4.5L19 7.5" : "M6 6l12 12M18 6L6 18"
          }
        />
      </svg>
    </span>
  );
}

/** The steps of a machine's setup, with what is under way above them. */
export function StepList({
  running,
  rows,
}: {
  /** The line shown while the request is under way; null once it answered. */
  running: string | null;
  rows: { key: VmStepKey; state: InstallStepState }[];
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="relative flex flex-col gap-[5px] rounded-md border border-line bg-raised px-[13px] pt-[13px] pb-[13px]">
      {running === null ? null : (
        <div className="flex min-h-9 items-center gap-[13px]">
          <PixLoader />
          <span className="shimmer font-medium">{running}</span>
        </div>
      )}
      <ul className="flex flex-col gap-[5px]">
        {rows.map(({ key, state }) => (
          <li key={key} className="flex min-h-9 items-start gap-[13px]">
            <StepIcon state={state} />
            <span className={cn("pt-px", state === "pending" && "t3")}>
              {t(`machines.install.steps.${key}`)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InstallFailure({
  message,
  detail,
}: {
  message: string;
  detail: string;
}) {
  const { t } = useTranslation("settings");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const command = sudoCommand(detail);
  const copy = async () => {
    const result = await copyText(command ?? "");
    if (!result.ok) {
      setCopied(false);
      setCopyError(result.error);
      return;
    }
    setCopyError(undefined);
    setCopied(true);
  };
  return (
    <div className="flex flex-col gap-[8px]">
      <p role="alert" className="m-err">
        {message}
      </p>
      {command === null && detail !== "" ? (
        <pre className="mono t2 whitespace-pre-wrap break-all text-xs">
          {detail}
        </pre>
      ) : null}
      {command === null ? null : (
        <div className="flex flex-col gap-2">
          <span className="t2 text-sm">{t("machines.install.command")}</span>
          <div className="card flex items-center gap-[13px] px-[13px] py-[8px]">
            <code className="mono grow break-all text-sm">{command}</code>
            <Button size="sm" variant="ghost" onClick={() => void copy()}>
              {copied
                ? t("machines.install.copied")
                : t("machines.install.copy")}
            </Button>
          </div>
          {copyError ? (
            <p role="alert" className="m-err">
              {copyError}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Installs felis-node on an added machine as soon as it opens; a failure can be retried. */
export function InstallMachineDialog({
  machineId,
  title,
  onClose,
}: {
  machineId: string;
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const install = useInstallMachine();
  const started = useRef(false);
  const { mutate } = install;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate(machineId);
  }, [mutate, machineId]);
  const failed = install.isSuccess
    ? failedInstallStep(install.data.steps)
    : null;
  const done = install.isSuccess && failed === null;
  const retry = install.isError || failed !== null;
  const outcome: InstallOutcome = install.isSuccess
    ? { status: "report", steps: install.data.steps }
    : install.isError
      ? { status: "error" }
      : { status: "pending" };
  const failure = install.isError
    ? { message: errorText(install.error), detail: "" }
    : failed === null
      ? null
      : {
          message: t("machines.install.failedAt", {
            step: t(`machines.install.steps.${failed.key}`),
          }),
          detail: failed.detail ?? "",
        };
  return (
    <FormDialog
      wide
      title={title}
      cancelLabel={t("machines.install.close")}
      submitLabel={
        retry ? t("machines.install.retry") : t("machines.install.finish")
      }
      canSubmit={install.isError || install.isSuccess}
      state={{ isPending: install.isPending, error: null }}
      onSubmit={() => (done ? onClose() : mutate(machineId))}
      onClose={onClose}
    >
      <StepList
        running={
          outcome.status === "pending" ? t("machines.install.running") : null
        }
        rows={installStepStates(outcome)}
      />
      {done ? <p className="text-sm">{t("machines.install.done")}</p> : null}
      {failure === null ? null : <InstallFailure {...failure} />}
    </FormDialog>
  );
}
