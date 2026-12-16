import { useTranslation } from "react-i18next";
import { errorText } from "../errors.ts";
import { useWhatsAppAuth } from "./api.ts";
import { QrCode } from "./qr-code.tsx";
import { CodeBlock, CopyButton, Waiting } from "./wizard-parts.tsx";

function PhoneCodeInstructions() {
  const { t } = useTranslation("gateway");
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-ink-2">
      <li>{t("steps.whatsapp.codeStep1")}</li>
      <li>{t("steps.whatsapp.codeStep2")}</li>
      <li>{t("steps.whatsapp.codeStep3")}</li>
    </ol>
  );
}

function QrInstructions() {
  const { t } = useTranslation("gateway");
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-ink-2">
      <li>{t("steps.whatsapp.qrStep1")}</li>
      <li>{t("steps.whatsapp.qrStep2")}</li>
      <li>{t("steps.whatsapp.qrStep3")}</li>
    </ol>
  );
}

export function WhatsAppAuthStep({
  workspaceId,
  connectionId,
  mode,
}: {
  workspaceId: string;
  connectionId: string | undefined;
  mode: "phone" | "qr";
}) {
  const { t } = useTranslation("gateway");
  const auth = useWhatsAppAuth(workspaceId, connectionId);
  if (auth.error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorText(auth.error)}
      </p>
    );
  }
  const data = auth.data;
  if (data?.phase === "error") {
    return (
      <p role="alert" className="text-sm text-danger">
        {data.error ?? t("status.error")}
      </p>
    );
  }
  if (data?.phase === "connected") {
    return (
      <div className="flex items-center gap-2 text-sm text-ok">
        <i aria-hidden="true" className="dot" />
        {t("status.connected")}
      </div>
    );
  }
  if (mode === "phone") {
    const code = data?.phase === "pairing_code" ? data.pairingCode : undefined;
    return (
      <>
        {code ? (
          <CodeBlock code={code} />
        ) : (
          <Waiting
            label={t("steps.whatsapp.waitingWhatsApp")}
            hint={t("steps.whatsapp.valid3Min")}
          />
        )}
        <PhoneCodeInstructions />
        {code ? (
          <Waiting
            label={t("steps.whatsapp.waitingWhatsApp")}
            hint={t("steps.whatsapp.valid3Min")}
          />
        ) : null}
      </>
    );
  }
  const qr = data?.phase === "qr" ? data.qr : undefined;
  return (
    <div className="flex flex-wrap items-center gap-5 max-sm:flex-col max-sm:items-start">
      {qr ? (
        <QrCode value={qr} label={t("steps.whatsapp.qrStepTitle")} />
      ) : (
        <Waiting label={t("steps.whatsapp.waitingWhatsApp")} />
      )}
      <QrInstructions />
    </div>
  );
}

export function WebhookBlock({ connectionId }: { connectionId: string }) {
  const { t } = useTranslation("gateway");
  const url = `${window.location.origin}/gateway/whatsapp/${connectionId}`;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="label">{t("steps.whatsapp.cloudWebhookLabel")}</span>
      <div className="flex flex-wrap items-center gap-2 rounded-sm border border-line-2 bg-raised px-3 py-2">
        <code className="mono min-w-0 flex-1 break-all text-xs">{url}</code>
        <CopyButton value={url} iconOnly />
      </div>
      <span className="t3 text-[13px]">
        {t("steps.whatsapp.cloudWebhookHint", { url })}
      </span>
    </div>
  );
}
