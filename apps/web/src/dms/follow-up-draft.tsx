import type { FollowUp } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../lib/clipboard.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useDraftFollowUp } from "./follow-up-queries.ts";

function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation("people");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const copy = async () => {
    const result = await copyText(text);
    if (!result.ok) {
      setCopied(false);
      setError(result.error);
      return;
    }
    setError(undefined);
    setCopied(true);
  };
  return (
    <span className="flex flex-col items-end gap-[5px]">
      <Button variant="ghost" size="sm" onClick={() => void copy()}>
        {copied ? t("followUps.copied") : t("followUps.copy")}
      </Button>
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** The agent's draft, to correct and use; or its offer to write one (D-358). */
export function FollowUpDraft({
  workspaceId,
  followUp,
  text,
  onText,
}: {
  workspaceId: string;
  followUp: FollowUp;
  text: string;
  onText: (text: string) => void;
}) {
  const { t } = useTranslation("people");
  const write = useDraftFollowUp(workspaceId);
  if (followUp.draft !== null) {
    return (
      <div className="flex flex-col gap-[5px]">
        <textarea
          className="input min-h-40 w-full py-2 text-sm leading-relaxed"
          aria-label={t("followUps.draft")}
          maxLength={4_000}
          value={text}
          onChange={(event) => onText(event.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="t3 text-xs">{t("followUps.draftHint")}</span>
          <CopyButton text={text} />
        </div>
      </div>
    );
  }
  if (!followUp.draftOffered) return null;
  return (
    <div className="flex flex-col items-start gap-[5px]">
      <Button
        variant="secondary"
        disabled={write.isPending}
        onClick={() => write.mutate(followUp.id)}
      >
        {write.isPending ? t("followUps.drafting") : t("followUps.draftOffer")}
      </Button>
      {write.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(write.error)}
        </p>
      ) : null}
    </div>
  );
}
