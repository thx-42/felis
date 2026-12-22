import { z } from "@felis/shared";
import { type AnyRoute, createRoute, useSearch } from "@tanstack/react-router";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { AuthLayout } from "./auth-layout.tsx";
import {
  claimCode,
  type DeviceStatus,
  formatCode,
  normalizeCode,
  sendDecision,
} from "./device-code.ts";

export const deviceSearchSchema = z.object({
  user_code: z.string().optional(),
});

/** The device approval page: a session route, outside the app shell. */
export function deviceRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/device",
    validateSearch: (search) => deviceSearchSchema.parse(search),
    component: DevicePage,
  });
}

/** Claims a code for the signed-in person, then follows its status. */
function useClaim(initialCode: string | undefined) {
  const initial = normalizeCode(initialCode ?? "");
  const [code, setCode] = useState(initial);
  const [claimed, setClaimed] = useState<string>();
  const [status, setStatus] = useState<DeviceStatus["status"]>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const claim = useCallback(async (value: string) => {
    setBusy(true);
    setFailed(false);
    setClaimed(undefined);
    setStatus(undefined);
    try {
      const result = await claimCode(value);
      setClaimed(value);
      setStatus(result.status);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (initial.length === 8) void claim(initial);
  }, [initial, claim]);

  function start(value: string) {
    setCode(value);
    void claim(value);
  }

  return { code, setCode, claimed, status, busy, failed, start };
}

/** Approves or denies the claimed code. */
function useDecision(code: string | undefined) {
  const [status, setStatus] = useState<DeviceStatus["status"]>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  function decide(approve: boolean) {
    if (code === undefined) return;
    setBusy(true);
    setFailed(false);
    sendDecision(code, approve)
      .then(() => setStatus(approve ? "approved" : "denied"))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  }

  return { status, busy, failed, decide };
}

function CodeLine({ code }: { code: string }) {
  const { t } = useTranslation("auth");
  return (
    <div className="flex flex-col gap-1">
      <span className="t3 text-sm">{t("device.codeLabel")}</span>
      <span className="mono text-2xl tracking-widest">{formatCode(code)}</span>
    </div>
  );
}

function Warning() {
  const { t } = useTranslation("auth");
  return (
    <aside className="flex items-start gap-2.5 rounded-sm border border-warn/40 bg-warn/10 p-3 text-sm text-warn">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="mt-0.5 flex-none"
      >
        <path d="M12 9v4M12 17h.01" />
        <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      </svg>
      <p>{t("device.warning")}</p>
    </aside>
  );
}

function Entry(props: {
  code: string;
  busy: boolean;
  failed: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { t } = useTranslation("auth");
  const complete = normalizeCode(props.code).length === 8;
  return (
    <form onSubmit={props.onSubmit} className="flex flex-col gap-4">
      <label htmlFor="device-code" className="field label">
        {t("device.codeLabel")}
        <Input
          id="device-code"
          value={props.code}
          onChange={(event) => props.onChange(event.target.value)}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          className="mono text-center text-xl tracking-widest"
        />
      </label>
      {props.failed ? (
        <p role="alert" className="text-sm text-danger">
          {t("device.expired")}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="accent"
        size="lg"
        className="w-full"
        disabled={props.busy || !complete}
      >
        {props.busy ? t("device.checking") : t("device.continue")}
      </Button>
    </form>
  );
}

function Review(props: {
  code: string;
  busy: boolean;
  failed: boolean;
  onApprove: () => void;
  onDeny: () => void;
}) {
  const { t } = useTranslation("auth");
  return (
    <div className="flex flex-col gap-4">
      <CodeLine code={props.code} />
      <p className="text-sm text-ink-2">{t("device.application")}</p>
      <Warning />
      {props.failed ? (
        <p role="alert" className="text-sm text-danger">
          {t("device.failed")}
        </p>
      ) : null}
      <div className="flex gap-3">
        <Button
          variant="secondary"
          className="flex-1"
          disabled={props.busy}
          onClick={props.onDeny}
        >
          {t("device.deny")}
        </Button>
        <Button
          variant="accent"
          className="flex-1"
          disabled={props.busy}
          onClick={props.onApprove}
        >
          {t("device.approve")}
        </Button>
      </div>
      <p className="t3 text-xs">{t("device.note")}</p>
    </div>
  );
}

function Result({ approved }: { approved: boolean }) {
  const { t } = useTranslation("auth");
  return (
    <p role="status" className="text-sm">
      {approved ? t("device.resultApproved") : t("device.resultDenied")}
    </p>
  );
}

export function DevicePage() {
  const { t } = useTranslation("auth");
  const { user_code: initialCode } = deviceSearchSchema.parse(
    useSearch({ strict: false }),
  );
  const claim = useClaim(initialCode);
  const decision = useDecision(claim.claimed);
  const status = decision.status ?? claim.status;

  if (status === "approved" || status === "denied") {
    return (
      <AuthLayout title={t("device.title")}>
        <Result approved={status === "approved"} />
      </AuthLayout>
    );
  }

  if (status === "pending" && claim.claimed !== undefined) {
    return (
      <AuthLayout title={t("device.title")}>
        <Review
          code={claim.claimed}
          busy={decision.busy}
          failed={decision.failed}
          onApprove={() => decision.decide(true)}
          onDeny={() => decision.decide(false)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("device.title")}>
      <Entry
        code={claim.code}
        busy={claim.busy}
        failed={claim.failed}
        onChange={claim.setCode}
        onSubmit={(event) => {
          event.preventDefault();
          const value = normalizeCode(claim.code);
          if (value.length === 8) claim.start(value);
        }}
      />
    </AuthLayout>
  );
}
