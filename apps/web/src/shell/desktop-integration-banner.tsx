import type { DesktopIntegration } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";

/** A band, like Docker's, while a Linux AppImage is not in the desktop's menu. */
export function DesktopIntegrationBanner() {
  const { t } = useTranslation("shell");
  const bridge = desktopBridge();
  const [state, setState] = useState<DesktopIntegration>("unsupported");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    // An older app has no such call: there is then nothing to offer.
    void bridge?.desktopIntegration?.().then(
      (next) => {
        if (live) setState(next);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [bridge]);
  if (state !== "missing" || bridge === undefined) return null;
  const run = async (
    action: (() => Promise<DesktopIntegration>) | undefined,
  ) => {
    if (action === undefined) return;
    setBusy(true);
    // The app tells how it went with a system notification.
    setState(await action().catch(() => "missing" as const));
    setBusy(false);
  };
  return (
    <div
      role="status"
      className="flex items-center gap-[13px] border-b border-line bg-raised px-[13px] py-2 text-sm text-ink-2"
    >
      <span aria-hidden="true">⚠</span>
      <p className="min-w-0 flex-1">{t("desktopIntegration.text")}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(bridge.installDesktopIntegration)}
        className="shrink-0 rounded-md bg-ink px-[13px] py-[5px] font-medium text-bg disabled:opacity-60"
      >
        {t(
          busy ? "desktopIntegration.installing" : "desktopIntegration.install",
        )}
      </button>
      <button
        type="button"
        disabled={busy}
        aria-label={t("desktopIntegration.dismiss")}
        title={t("desktopIntegration.dismiss")}
        onClick={() => void run(bridge.dismissDesktopIntegration)}
        className="shrink-0 rounded-md px-2 py-[5px] text-ink-3 hover:text-ink"
      >
        ×
      </button>
    </div>
  );
}
