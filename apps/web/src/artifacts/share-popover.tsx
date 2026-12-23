import {
  type ArtifactSummary,
  type ArtifactVisibility,
  artifactVisibilities,
} from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { roomOf } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { copyText } from "../lib/clipboard.ts";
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

/** Who may open the artifact, and the public link: only a human chooses (D-121). */
export function SharePanel({ artifact }: { artifact: ArtifactSummary }) {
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
    <div className="m-mk-card">
      <fieldset className="m-set0 m-mk0 m-box">
        <legend className="sr-only">{t("share.title")}</legend>
        {choices.map((visibility) => (
          <button
            key={visibility}
            type="button"
            aria-pressed={current === visibility}
            disabled={change.isPending}
            onClick={() => choose(visibility)}
            className="m-row"
          >
            <span className="m-tx">{t(`share.${visibility}`)}</span>
            {current === visibility ? (
              <span className="m-ok">
                <Icon name="ok" />
              </span>
            ) : null}
          </button>
        ))}
      </fieldset>
      {current === "private" ? null : (
        <div className="m-sharelink">
          <input
            readOnly
            value={link}
            aria-label={t("share.public")}
            onFocus={(event) => event.currentTarget.select()}
            className="m-fld"
          />
          <button
            type="button"
            className="m-bt m-go"
            onClick={() => void copy()}
          >
            {copied ? t("share.copied") : t("share.copyLink")}
          </button>
        </div>
      )}
      {copyError ? (
        <p role="alert" className="m-err-text">
          {copyError}
        </p>
      ) : null}
      {change.error ? (
        <small role="alert" className="m-err-text">
          {change.error.message}
        </small>
      ) : null}
    </div>
  );
}

/** A sheet with who may open the artifact. */
export function SharePopover({
  artifact,
  onClose,
}: {
  artifact: ArtifactSummary;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <Sheet title={t("share.title")} onClose={onClose}>
      <SharePanel artifact={artifact} />
    </Sheet>
  );
}
