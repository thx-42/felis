import type { SafeState } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { ToolPage } from "../shell/tool-page.tsx";
import type { NewKind } from "./kind-fields.tsx";
import {
  forgetSafe,
  lockOnLeave,
  lockSafe,
  pingSafe,
  useSafeState,
} from "./queries.ts";
import { NewMenu, SafeOpen } from "./safe-open.tsx";
import { Unlock } from "./unlock.tsx";

const pingEveryMs = 30_000;

/**
 * Keeps the vault open while the human works in it: each click or key tells
 * the server, at most every 30 s. Leaving the space or the page locks it.
 */
function useOpenLife(open: boolean) {
  const queryClient = useQueryClient();
  const lastPing = useRef(0);
  useEffect(() => {
    if (!open) return;
    lastPing.current = Date.now();
    function active() {
      if (Date.now() - lastPing.current < pingEveryMs) return;
      lastPing.current = Date.now();
      void pingSafe(queryClient);
    }
    function leave() {
      lockOnLeave(queryClient);
    }
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
      window.removeEventListener("pagehide", leave);
      void lockSafe(queryClient);
    };
  }, [open, queryClient]);
}

/** Seconds left before the vault locks itself; it locks at zero. */
function useCountdown(remainingMs: number | null, since: number) {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = remainingMs === null ? 0 : remainingMs - (now - since);
  useEffect(() => {
    if (remainingMs !== null && left <= 0) forgetSafe(queryClient);
  }, [left, remainingMs, queryClient]);
  return Math.max(0, Math.ceil(left / 1000));
}

function LockPan({
  remainingMs,
  since,
}: {
  remainingMs: number | null;
  since: number;
}) {
  const { t } = useTranslation("safe");
  const queryClient = useQueryClient();
  const seconds = useCountdown(remainingMs, since);
  const minutes = Math.ceil(seconds / 60);
  return (
    <div className="m-pan">
      <div className="m-flx">
        <Icon name="lock" />
        <span className="m-gr">
          {seconds > 60
            ? t("open.locksIn", { count: minutes })
            : t("open.locksSoon", { count: seconds })}
        </span>
        <button
          type="button"
          className="m-bt"
          onClick={() => void lockSafe(queryClient)}
        >
          {t("open.lock")}
        </button>
      </div>
    </div>
  );
}

/** Nothing is listed before it is opened: only the way in. */
function LockedPan({ state }: { state: SafeState }) {
  const { t } = useTranslation("safe");
  const [opening, setOpening] = useState(false);
  return (
    <div className="m-pan">
      <div className="m-flx">
        <Icon name="lock" />
        <span className="m-gr">{t("unlock.title")}</span>
        <button
          type="button"
          className="m-bt m-go"
          onClick={() => setOpening(true)}
        >
          {t("unlock.start")}
        </button>
      </div>
      {opening ? (
        <Unlock state={state} onClose={() => setOpening(false)} />
      ) : null}
    </div>
  );
}

/** The passwords of a space (D-097): locked until signed in again with a 2FA code. */
export function SafePage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("safe");
  const state = useSafeState();
  const open = state.data?.unlocked === true;
  const [creating, setCreating] = useState<NewKind>();
  useOpenLife(open);
  return (
    <ToolPage
      workspaceId={workspaceId}
      title={t("title")}
      text={t("text")}
      action={open ? <NewMenu onPick={setCreating} /> : null}
    >
      {state.data === undefined ? null : open ? (
        <>
          <LockPan
            remainingMs={state.data.remainingMs}
            since={state.dataUpdatedAt}
          />
          <SafeOpen
            workspaceId={workspaceId}
            creating={creating}
            onCreated={() => setCreating(undefined)}
          />
        </>
      ) : (
        <LockedPan state={state.data} />
      )}
    </ToolPage>
  );
}
