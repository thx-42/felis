import type { GatewayPairing } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../errors.ts";
import { CodeBlock, Waiting, WarningBox } from "./wizard-parts.tsx";

/** Whole seconds left until the server deadline, rounded up for display. */
function secondsLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

/** A pairing code clock in mm:ss, counted down from the server's expiresAt. */
function pairingClock(expiresAt: number, now: number): string {
  const seconds = secondsLeft(expiresAt, now);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function usePairingClock(expiresAt: number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  const expired = expiresAt !== undefined && now >= expiresAt;
  useEffect(() => {
    if (expiresAt === undefined || expired) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, expired]);
  return {
    expired,
    clock: expiresAt === undefined ? "" : pairingClock(expiresAt, now),
  };
}

/** The code, its countdown and the waiting line shared by every pairing screen. */
export function PairingLink({
  pairing,
  pending,
  error,
  who,
}: {
  pairing: GatewayPairing | undefined;
  pending: boolean;
  error: unknown;
  who: string;
}) {
  const { t } = useTranslation("gateway");
  const { expired, clock } = usePairingClock(pairing?.expiresAt);
  if (expired) {
    return <WarningBox>{t("pairing.expired")}</WarningBox>;
  }
  return (
    <>
      {pairing ? (
        <p className="text-ink-2">{t("pairing.prompt", { who })}</p>
      ) : null}
      {pairing ? <CodeBlock code={pairing.code} /> : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {pending || pairing ? (
        <Waiting
          label={t("pairing.waiting")}
          hint={pairing ? t("pairing.validFor", { clock }) : undefined}
        />
      ) : null}
    </>
  );
}
