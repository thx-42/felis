import {
  type ArtifactSummary,
  type ArtifactVisibility,
  artifactVisibilities,
} from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { roomOf } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { useChangeArtifact } from "./queries.ts";

/** The address anyone with the link opens. */
export function publicLink(slug: string): string {
  return `${window.location.origin}/a/${slug}`;
}

/** Only what was made in a room can be kept to those who see it (D-230). */
function useChoices(artifact: ArtifactSummary): ArtifactVisibility[] {
  const sidebar = useSidebar(artifact.workspaceId).data;
  const room = roomOf(sidebar, artifact.threadId ?? undefined);
  return artifactVisibilities.filter(
    (choice) =>
      choice !== "room" || room !== undefined || artifact.visibility === "room",
  );
}

function useCopyLink(link: string) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const copy = async () => {
    const result = await copyText(link);
    if (!result.ok) {
      setCopied(false);
      setError(result.error);
      return;
    }
    setError(undefined);
    setCopied(true);
  };
  return { copied, error, copy };
}

/** Who may open the artifact: only a human chooses (D-121). */
export function SharePopover({
  artifact,
  onClose,
}: {
  artifact: ArtifactSummary;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const change = useChangeArtifact(artifact.id);
  const link = publicLink(artifact.slug);
  const { copied, error: copyError, copy } = useCopyLink(link);
  const choices = useChoices(artifact);
  // Shown at once; the server's answer, or its refusal, has the last word.
  const [current, setCurrent] = useState(artifact.visibility);
  useEffect(() => setCurrent(artifact.visibility), [artifact.visibility]);
  const choose = (visibility: ArtifactVisibility) => {
    setCurrent(visibility);
    change.mutate(
      { visibility },
      { onError: () => setCurrent(artifact.visibility) },
    );
  };
  return (
    <div
      role="dialog"
      aria-label={t("share.title")}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Escape closes this dialog only, not the artifact window behind it.
        event.stopPropagation();
        onClose();
      }}
      className="pop absolute top-14 right-5 z-30 grid w-[min(92vw,340px)] gap-1 p-2 text-sm"
    >
      <b className="px-2.5 pt-1 pb-2 font-semibold">{t("share.title")}</b>
      {choices.map((visibility) => (
        <label
          key={visibility}
          className={cn(
            "row min-h-[38px] cursor-pointer text-sm",
            current === visibility && "on",
          )}
        >
          <input
            type="radio"
            name="visibility"
            className="accent-[var(--accent)]"
            checked={current === visibility}
            disabled={change.isPending}
            onChange={() => choose(visibility)}
          />
          {t(`share.${visibility}`)}
        </label>
      ))}
      {current === "private" ? null : (
        <div className="mx-1 mt-2 mb-0.5 flex gap-2">
          <input
            readOnly
            value={link}
            aria-label={t("share.public")}
            onFocus={(event) => event.currentTarget.select()}
            className="input mono h-[34px] min-w-0 flex-1 text-xs"
          />
          <Button
            variant="secondary"
            size="sm"
            className="h-[34px]"
            onClick={() => void copy()}
          >
            {copied ? t("share.copied") : t("share.copy")}
          </Button>
        </div>
      )}
      {copyError ? (
        <p role="alert" className="px-2.5 text-xs text-danger">
          {copyError}
        </p>
      ) : null}
      {change.error ? (
        <small className="px-2.5 text-xs text-danger">
          {change.error.message}
        </small>
      ) : null}
    </div>
  );
}
