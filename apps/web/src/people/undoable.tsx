import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** How long a choice waits before it is sent, so a wrong click can be undone. */
export const undoDelay = 5_000;

type Waiting = { yes: boolean; timer: ReturnType<typeof setTimeout> };

/**
 * Holds each yes/no choice a few seconds before `send` runs it. Undo drops it;
 * leaving the page sends what was waiting.
 */
export function useUndoable(send: (id: string, yes: boolean) => Promise<void>) {
  const [waiting, setWaiting] = useState<Record<string, boolean>>({});
  const timers = useRef(new Map<string, Waiting>());
  const sendRef = useRef(send);
  sendRef.current = send;
  const [error, setError] = useState<unknown>(null);
  const fire = useCallback((id: string, yes: boolean) => {
    timers.current.delete(id);
    setWaiting(({ [id]: _, ...rest }) => rest);
    sendRef.current(id, yes).catch(setError);
  }, []);
  const choose = useCallback(
    (id: string, yes: boolean) => {
      clearTimeout(timers.current.get(id)?.timer);
      const timer = setTimeout(() => fire(id, yes), undoDelay);
      timers.current.set(id, { yes, timer });
      setWaiting((now) => ({ ...now, [id]: yes }));
      setError(null);
    },
    [fire],
  );
  const undo = useCallback((id: string) => {
    clearTimeout(timers.current.get(id)?.timer);
    timers.current.delete(id);
    setWaiting(({ [id]: _, ...rest }) => rest);
  }, []);
  useEffect(
    () => () => {
      for (const [id, { yes, timer }] of timers.current) {
        clearTimeout(timer);
        sendRef.current(id, yes).catch(() => undefined);
      }
    },
    [],
  );
  return { waiting, choose, undo, error };
}

const checkPath = "M5 12.5l4.5 4.5L19 7.5";
const crossPath = "M6 6l12 12M18 6L6 18";

/** True / false as two small keys shaped like the send key, or the undo once chosen. */
export function YesNo({
  name,
  waiting,
  disabled = false,
  onChoose,
  onUndo,
}: {
  name: string;
  waiting: boolean | undefined;
  disabled?: boolean;
  onChoose: (yes: boolean) => void;
  onUndo: () => void;
}) {
  const { t } = useTranslation("people");
  if (waiting !== undefined)
    return (
      <span className="flex flex-none items-center gap-2 text-xs">
        <span className={waiting ? "text-ok" : "t3"}>
          {t(waiting ? "check.true" : "check.false")}
        </span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onUndo}>
          {t("check.undo")}
        </button>
      </span>
    );
  return (
    <span className="flex flex-none gap-1.5">
      {[true, false].map((yes) => (
        <button
          key={String(yes)}
          type="button"
          disabled={disabled}
          aria-label={t(yes ? "check.markTrue" : "check.markFalse", { name })}
          title={t(yes ? "check.true" : "check.false")}
          className={cn("btn size-8 rounded-[10px] p-0", yes && "btn-primary")}
          onClick={() => onChoose(yes)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
          >
            <path d={yes ? checkPath : crossPath} />
          </svg>
        </button>
      ))}
    </span>
  );
}
