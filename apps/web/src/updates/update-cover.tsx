import type { UpdateStep } from "@felis/shared";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { desktopBridge } from "../desktop/bridge.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";

/** Over the whole window, which nothing behind can be used from. */
function Cover({
  role,
  tone,
  children,
}: {
  role: "status" | "alert";
  tone: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-bg text-ink"
    >
      <span aria-hidden="true" className={cn("fade fade-down long", tone)} />
      <div
        role={role}
        className="relative grid h-full place-content-center justify-items-center gap-[26px] p-7 text-center"
      >
        <span className="grid size-[104px] place-items-center rounded-[28px] bg-raised">
          <CatAvatar seed="felis" kind="human" size={72} />
        </span>
        {children}
      </div>
    </dialog>
  );
}

const steps: UpdateStep[] = ["backup", "install", "restart"];

export function InstallingCover({ step }: { step: UpdateStep }) {
  const { t } = useTranslation("updates");
  const at = steps.indexOf(step);
  const inApp = desktopBridge() !== undefined;
  return (
    <Cover role="status" tone="o-15">
      <h2 className="font-semibold text-[28px] tracking-tight">
        {t("cover.title")}
      </h2>
      <ol className="flex w-[min(320px,80vw)] flex-col gap-3.5 text-left text-[15px]">
        {steps.map((one, index) => (
          <li
            key={one}
            aria-current={index === at ? "step" : undefined}
            className={cn(
              "grid grid-cols-[20px_1fr_auto] items-center gap-3",
              index === at
                ? "font-medium"
                : index < at
                  ? "text-ink-2"
                  : "text-ink-3",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-[18px] place-items-center rounded-full border-[1.5px] border-line-2 text-[11px]",
                index < at && "border-ok bg-ok text-bg",
              )}
            >
              {index < at ? "✓" : ""}
            </span>
            <span>
              {one === "restart" && inApp
                ? t("cover.reopen")
                : t(`cover.${one}`)}
            </span>
            {index === at ? <PixLoader /> : null}
          </li>
        ))}
      </ol>
    </Cover>
  );
}

export function FailedCover({
  version,
  noSpace,
  onBack,
  onRetry,
}: {
  version: string;
  noSpace: boolean;
  onBack: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation("updates");
  return (
    <Cover role="alert" tone="o-10 [--fade:var(--danger)]">
      <h2 className="font-semibold text-[28px] tracking-tight">
        {t("failed.title")}
      </h2>
      <p className="max-w-[44ch] text-[15px] text-ink-2">
        {noSpace
          ? t("failed.noSpace", { version })
          : t("failed.text", { version })}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="accent" onClick={onBack}>
          {t("failed.back")}
        </Button>
        <Button variant="secondary" onClick={onRetry}>
          {t("failed.retry")}
        </Button>
      </div>
    </Cover>
  );
}
