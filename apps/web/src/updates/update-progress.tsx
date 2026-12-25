import type { InstanceUpdate } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import {
  useAppUpdate,
  useInstanceActions,
  useInstanceUpdate,
} from "./queries.ts";
import { FailedCover, InstallingCover } from "./update-cover.tsx";
import { useInstallStep } from "./use-restart.ts";
import { readyAlone } from "./use-updates.ts";

function Installed({
  version,
  onClose,
}: {
  version: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("updates");
  return (
    <div
      role="status"
      className="pop fixed top-[70px] right-5 z-40 flex w-[min(380px,calc(100vw-40px))] items-center gap-[13px] rounded-lg p-[13px] text-sm max-md:top-3.5"
    >
      <span className="grid size-[38px] flex-none place-items-center rounded-md bg-raised">
        <FelisCat size={28} />
      </span>
      <span className="flex-1">{t("installed", { version })}</span>
      <Link
        to="/settings"
        search={{ section: "updates" }}
        onClick={onClose}
        className="btn btn-sm"
      >
        {t("news")}
      </Link>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("close")}
        className="icon-btn"
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/** The page was made by the old version: the new one is loaded in its place. */
function useNewPage(update: InstanceUpdate | null | undefined) {
  const app = useAppUpdate();
  const first = useRef<string>(undefined);
  const asked = useRef<string>(undefined);
  const current = update?.current;
  const appReady = readyAlone(app.state) !== null;
  const { install } = app;
  useEffect(() => {
    if (current === undefined) return;
    first.current ??= current;
    // Asked once: `install` is a new function at each render.
    if (first.current === current || asked.current === current) return;
    asked.current = current;
    // The Mac app follows its instance, in the same restart.
    if (appReady) install();
    else window.location.reload();
  }, [current, appReady, install]);
}

/** An installation as it goes, then how it ended. */
export function UpdateProgress() {
  const query = useInstanceUpdate();
  const actions = useInstanceActions();
  const update = query.data;
  const installing = update?.phase === "installing";
  const step = useInstallStep(installing, () => void query.refetch());
  useNewPage(update);
  if (!update) return null;
  if (installing) return <InstallingCover step={step} />;
  const { outcome, current } = update;
  if (outcome === null) return null;
  if (outcome.ok) {
    return <Installed version={current} onClose={actions.dismiss} />;
  }
  const retry = async () => {
    // Found again first: felis restarted since it was downloaded.
    if (await actions.check()) actions.install("now");
  };
  return (
    <FailedCover
      version={current}
      noSpace={outcome.noSpace}
      onBack={actions.dismiss}
      onRetry={() => void retry()}
    />
  );
}
