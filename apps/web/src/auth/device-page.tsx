import { z } from "@felis/shared";
import { type AnyRoute, createRoute, useSearch } from "@tanstack/react-router";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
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
    <div className="flex flex-col gap-[5px] text-center">
      <span className="m-lb">{t("device.codeLabel")}</span>
      <span className="m-cd9">{formatCode(code)}</span>
    </div>
  );
}

function Warning() {
  const { t } = useTranslation("auth");
  return (
    <aside className="m-warn text-sm">
      <Icon name="info" className="size-4 flex-none" />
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
    <form onSubmit={props.onSubmit} className="m-form">
      <label htmlFor="device-code" className="m-field">
        <span className="m-lb">{t("device.codeLabel")}</span>
        <input
          id="device-code"
          value={props.code}
          onChange={(event) => props.onChange(event.target.value)}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          className="m-fld m-cd9"
        />
      </label>
      {props.failed ? (
        <p role="alert" className="m-error">
          {t("device.expired")}
        </p>
      ) : null}
      <button
        type="submit"
        className="m-bt m-go"
        disabled={props.busy || !complete}
      >
        {props.busy ? t("device.checking") : t("device.continue")}
      </button>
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
    <div className="m-form">
      <CodeLine code={props.code} />
      <p className="t2 text-sm">{t("device.application")}</p>
      <Warning />
      {props.failed ? (
        <p role="alert" className="m-error">
          {t("device.failed")}
        </p>
      ) : null}
      <div className="m-two">
        <button
          type="button"
          className="m-bt"
          disabled={props.busy}
          onClick={props.onDeny}
        >
          {t("device.deny")}
        </button>
        <button
          type="button"
          className="m-bt m-go"
          disabled={props.busy}
          onClick={props.onApprove}
        >
          {t("device.approve")}
        </button>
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
      <AuthLayout hue={200} title={t("device.authorizeTitle")}>
        <Result approved={status === "approved"} />
      </AuthLayout>
    );
  }

  if (status === "pending" && claim.claimed !== undefined) {
    return (
      <AuthLayout hue={200} title={t("device.authorizeTitle")}>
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
    <AuthLayout
      hue={200}
      title={t("device.authorizeTitle")}
      subtitle={t("device.authorizeSubtitle")}
    >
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
