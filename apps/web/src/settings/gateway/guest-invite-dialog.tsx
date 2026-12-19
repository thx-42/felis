import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { errorText } from "../errors.ts";
import { glyphs } from "./glyphs.ts";
import { GatewayDialog } from "./modal.tsx";
import { CodeBlock, Waiting } from "./wizard-parts.tsx";

/** Shows a guest's one-time code, to forward privately to the invited person. */
export function GuestInviteDialog({
  who,
  code,
  pending,
  error,
  onClose,
}: {
  who: string;
  code: string | undefined;
  pending: boolean;
  error: unknown;
  onClose: () => void;
}) {
  const { t } = useTranslation("gateway");
  const title = t("detail.guestDialogTitle");
  return (
    <GatewayDialog narrow label={title} onClose={onClose}>
      <div className="flex min-h-0 flex-col">
        <div className="flex flex-col gap-4 p-6">
          <h2 className="h2 min-w-0">{title}</h2>
          <p className="text-sm text-ink-2">{t("detail.guestExplain")}</p>
          {code === undefined ? null : <CodeBlock code={code} />}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {errorText(error)}
            </p>
          ) : null}
          {pending ? <Waiting label={t("detail.guestGenerating")} /> : null}
          {code === undefined ? null : (
            <p className="text-sm text-ink-2">
              {t("detail.guestCodeHint", { who })}
            </p>
          )}
          <p className="flex items-start gap-2 text-[13px] text-ink-3">
            <LineIcon d={glyphs.lock} className="mt-0.5 size-3.5 flex-none" />
            <span>{t("detail.guestPersonalCode")}</span>
          </p>
        </div>
        <footer className="flex justify-end gap-2 border-line border-t px-5 py-3.5">
          <Button variant="ghost" onClick={onClose}>
            {t("detail.guestClose")}
          </Button>
        </footer>
      </div>
    </GatewayDialog>
  );
}
