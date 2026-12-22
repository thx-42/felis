import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { PixLoader } from "../ui/pix-loader.tsx";

/** Why the message has not left yet: its project is being turned on. */
export function WakingLine({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  return (
    <p role="status" className="flex items-center gap-2 text-ink-2 text-sm">
      <PixLoader />
      <span>{t("code.wake.waking", { name: project.name })}</span>
    </p>
  );
}
