import type { Project } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../../settings/errors.ts";
import { Button } from "../../ui/button.tsx";
import { PixLoader } from "../../ui/pix-loader.tsx";
import { useStartProject } from "../queries.ts";

function PowerIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v8M6.3 7a8 8 0 1 0 11.4 0" />
    </svg>
  );
}

/** A project that is off: one quiet card, one button to wake it. */
export function ProjectStateCard({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { t } = useTranslation("projects");
  const start = useStartProject(workspaceId);
  const [error, setError] = useState<Error | null>(null);
  const transitional =
    project.state === "starting" || project.state === "stopping";
  const archived = project.state === "archived";
  const failure = error ?? start.error;
  return (
    <section className="card relative flex flex-wrap items-center gap-5 overflow-hidden p-5 md:p-7">
      <span
        className="fade fade-right o-15 [--fade:var(--accent)]"
        aria-hidden="true"
      />
      <span
        aria-hidden="true"
        className="relative grid size-14 flex-none place-items-center rounded-2xl bg-raised text-ink-2"
      >
        <PowerIcon />
      </span>
      <div className="relative flex min-w-[min(100%,12rem)] flex-1 flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight md:text-2xl">
          {archived
            ? t("state.archived")
            : transitional
              ? t(`state.${project.state}`)
              : t("power.offTitle")}
        </h2>
        {archived || transitional ? null : (
          <p className="t2 text-sm">{t("power.offText")}</p>
        )}
        {failure === null ? null : (
          <p role="alert" className="text-xs text-danger">
            {errorText(failure)}
          </p>
        )}
      </div>
      {transitional ? (
        <span className="relative flex items-center gap-2 text-sm text-ink-2">
          <PixLoader />
          <span className="shimmer">{t(`state.${project.state}`)}</span>
        </span>
      ) : archived ? null : (
        <Button
          variant="secondary"
          size="lg"
          className="relative"
          disabled={start.isPending}
          onClick={() => {
            setError(null);
            start.mutate(project.id, { onError: setError });
          }}
        >
          <PowerIcon size={16} />
          {t("power.start")}
        </Button>
      )}
    </section>
  );
}
