import type { ListedArtifact, MakingThread } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Sheet } from "../kit/sheet.tsx";
import { useArtifact } from "./queries.ts";

const recentShown = 8;

function VersionGroup({
  artifact,
  workspaceId,
  making,
  onClose,
}: {
  artifact: ListedArtifact;
  workspaceId: string;
  making: MakingThread[];
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const navigate = useNavigate();
  const query = useArtifact(artifact.id);
  const date = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const versions = (query.data?.versions ?? []).slice(0, 5);
  const open = (version: number) => {
    onClose();
    const madeOnPage = making.some(
      (entry) => entry.threadId === artifact.chatThreadId,
    );
    if (madeOnPage && artifact.threadId !== null) {
      void navigate({
        to: "/w/$workspaceId/artifacts/$threadId",
        params: { workspaceId, threadId: artifact.threadId },
        search: { artifact: artifact.id, version },
      });
      return;
    }
    if (artifact.threadId !== null) {
      void navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId, threadId: artifact.threadId },
        search: { artifact: artifact.id, version },
      });
      return;
    }
    void navigate({ to: "/a/$slug", params: { slug: artifact.slug } });
  };
  return (
    <div className="m-vhist-group">
      <h3 className="m-sub">{artifact.title}</h3>
      {query.isError ? (
        <p className="m-hint2">{t("versions.unavailable")}</p>
      ) : query.data === undefined ? (
        <p className="m-hint2">{t("versions.loading")}</p>
      ) : (
        <div className="m-box">
          {versions.map((entry) => (
            <button
              key={entry.number}
              type="button"
              className="m-row"
              onClick={() => open(entry.number)}
            >
              <span className="m-tx">
                <b>
                  {t("versions.item", { version: entry.number })}
                  {entry.number === artifact.version
                    ? ` · ${t("versions.current")}`
                    : ""}
                </b>
                <p>{date.format(entry.createdAt)}</p>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The creations the member can see, each with its recent versions. */
export function GalleryVersions({
  workspaceId,
  artifacts,
  making,
  onClose,
}: {
  workspaceId: string;
  artifacts: ListedArtifact[];
  making: MakingThread[];
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const recent = artifacts.slice(0, recentShown);
  return (
    <Sheet title={t("versions.title")} onClose={onClose}>
      {recent.length === 0 ? (
        <p className="m-hint2" style={{ textAlign: "left" }}>
          {t("versions.empty")}
        </p>
      ) : (
        <div className="m-vhist">
          {recent.map((artifact) => (
            <VersionGroup
              key={artifact.id}
              artifact={artifact}
              workspaceId={workspaceId}
              making={making}
              onClose={onClose}
            />
          ))}
        </div>
      )}
    </Sheet>
  );
}
