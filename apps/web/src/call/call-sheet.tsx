import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pix } from "../kit/bits.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { useCall } from "./use-call.ts";

/** A call with whom the conversation is with; what is said stays written there. */
export function CallSheet({
  threadId,
  name,
  face,
  onClose,
}: {
  threadId: string;
  name: string;
  face: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const { phase, error, done, retry } = useCall(threadId);
  return (
    <Sheet label={t("call.with", { name })} onClose={onClose}>
      <div className="m-hero m-call">
        {face}
        <h1>{name}</h1>
        <p role="status">{t(`call.${phase}`)}</p>
        {phase === "unready" || phase === "stopped" ? null : <Pix />}
      </div>
      {error === undefined || phase === "unready" ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      <div className="m-form">
        {phase === "unready" ? (
          <Link
            to="/settings"
            search={{ section: "voice" }}
            className="m-bt m-go"
          >
            {t("call.settings")}
          </Link>
        ) : null}
        {phase === "stopped" ? (
          <button type="button" className="m-bt m-go" onClick={retry}>
            {t("call.retry")}
          </button>
        ) : null}
        {phase === "listening" ? (
          <button type="button" className="m-bt" onClick={done}>
            {t("call.done")}
          </button>
        ) : null}
        <button type="button" className="m-bt" onClick={onClose}>
          {t("call.hangUp")}
        </button>
      </div>
    </Sheet>
  );
}
