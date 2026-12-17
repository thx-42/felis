import type { InstanceReset } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiVoid } from "../lib/api.ts";
import { useMachineList } from "../settings/machines-queries.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { isNightly } from "./nightly.tsx";
import { Cover } from "./update-cover.tsx";

const resetIcon = "M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4";
const warnIcon = "M12 4 2.5 20h19L12 4ZM12 10v4M12 17.5v.01";
/** The second button waits this long: time to read what is about to go. */
const holdSeconds = 5;

/** Seconds left before the final button may be pressed. */
function useCountdown(from: number): number {
  const [left, setLeft] = useState(from);
  useEffect(() => {
    if (left === 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return left;
}

/** Felis stops, then answers again, empty: the page starts over from there. */
function useBackEmpty(active: boolean): void {
  const down = useRef(false);
  useQuery({
    queryKey: ["instance", "reset", "health"],
    queryFn: async () => {
      const response = await fetch("/api/health").catch(() => undefined);
      if (response?.ok !== true) down.current = true;
      else if (down.current) window.location.assign("/");
      return down.current;
    },
    enabled: active,
    refetchInterval: 1000,
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
}

function ResettingCover() {
  const { t } = useTranslation("updates");
  useBackEmpty(true);
  return (
    <Cover role="status" tone="o-15">
      <h2 className="font-semibold text-[28px] tracking-tight">
        {t("reset.resetting")}
      </h2>
      <PixLoader />
    </Cover>
  );
}

export function ResetConfirm({
  onClose,
  onReset,
  failed,
  pending = false,
}: {
  onClose: () => void;
  onReset: () => void;
  failed: boolean;
  pending?: boolean;
}) {
  const { t } = useTranslation("updates");
  const left = useCountdown(holdSeconds);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-40 flex w-[min(27.5rem,95vw)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border border-danger/40 bg-surface p-6 text-ink shadow-[var(--shadow-pop)]">
          <Dialog.Title className="flex items-center gap-2.5 font-semibold text-danger text-lg">
            <LineIcon d={warnIcon} className="size-5 flex-none" />
            {t("reset.title")}
          </Dialog.Title>
          <Dialog.Description asChild>
            <div className="flex flex-col gap-3 text-ink-2 text-sm">
              <p className="rounded-md bg-danger/10 p-3 font-medium text-danger">
                {t("reset.warning")}
              </p>
              <p>{t("reset.what")}</p>
              <p>{t("reset.after")}</p>
            </div>
          </Dialog.Description>
          {failed ? (
            <p role="alert" className="text-danger text-xs">
              {t("reset.failed")}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 max-md:flex-col-reverse">
            <Button variant="ghost" onClick={onClose}>
              {t("reset.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={left > 0 || pending}
              onClick={onReset}
            >
              {left > 0
                ? t("reset.confirmIn", { seconds: left })
                : t("reset.confirm")}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * At the bottom of Settings › This computer, a nightly's administrator only:
 * erases the whole instance to start it over (D-259). A warning, then a
 * button that waits.
 */
export function ResetSection() {
  return isNightly() ? <AdminReset /> : null;
}

function AdminReset() {
  const { t } = useTranslation("updates");
  const isAdmin = useMachineList().data != null;
  const [open, setOpen] = useState(false);
  const reset = useMutation({
    mutationFn: () =>
      apiVoid("/api/instance/reset", {
        method: "POST",
        body: { confirm: "reset" } satisfies InstanceReset,
      }),
  });
  if (!isAdmin) return null;
  if (reset.isSuccess) return <ResettingCover />;
  return (
    <section className="card flex flex-wrap items-center gap-4 border-danger/40 px-[22px] py-5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="h2 text-danger">{t("reset.button")}</h3>
        <p className="t3 text-sm">{t("reset.hint")}</p>
      </div>
      <Button variant="danger" onClick={() => setOpen(true)}>
        <LineIcon d={resetIcon} className="size-4 flex-none" />
        {t("reset.button")}
      </Button>
      {open ? (
        <ResetConfirm
          failed={reset.isError}
          pending={reset.isPending}
          onClose={() => {
            setOpen(false);
            reset.reset();
          }}
          onReset={() => reset.mutate()}
        />
      ) : null}
    </section>
  );
}
