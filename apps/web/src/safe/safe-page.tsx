import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import {
  forgetSafe,
  lockOnLeave,
  lockSafe,
  pingSafe,
  useSafeState,
} from "./queries.ts";
import { SafeOpen } from "./safe-open.tsx";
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

function LockGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
    </svg>
  );
}

function LockBar({
  remainingMs,
  since,
}: {
  remainingMs: number | null;
  since: number;
}) {
  const { t } = useTranslation("safe");
  const queryClient = useQueryClient();
  const seconds = useCountdown(remainingMs, since);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="flex h-12 flex-none items-center gap-3 border-b border-line pl-5 pr-4">
      <span className="t3 flex">
        <LockGlyph />
      </span>
      <span className="t3 text-[13px]">{t("open.locksIn", { clock })}</span>
      <div className="flex-1" />
      <Button
        variant="ghost"
        size="sm"
        className="gap-1.5"
        onClick={() => void lockSafe(queryClient)}
      >
        <LockGlyph />
        {t("open.lock")}
      </Button>
    </div>
  );
}

/** The vault space (D-097): locked until signed in again with a 2FA code. */
export function SafePage({ workspaceId }: { workspaceId: string }) {
  const state = useSafeState();
  const open = state.data?.unlocked === true;
  useOpenLife(open);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg">
      {open && state.data ? (
        <LockBar
          remainingMs={state.data.remainingMs}
          since={state.dataUpdatedAt}
        />
      ) : null}
      {state.data === undefined ? null : open ? (
        <SafeOpen workspaceId={workspaceId} />
      ) : (
        <Unlock state={state.data} />
      )}
    </div>
  );
}
