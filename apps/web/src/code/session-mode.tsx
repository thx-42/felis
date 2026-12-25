import { type ProjectSession, sessionModeSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { MenuSelect } from "../ui/menu-select.tsx";
import { useSetMode } from "./sessions-queries.ts";

/** What the session may do without asking, one of four (D-176). */
export function SessionMode({
  workspaceId,
  session,
}: {
  workspaceId: string;
  session: ProjectSession;
}) {
  const { t } = useTranslation("projects");
  const set = useSetMode(workspaceId, session);
  return (
    <>
      <MenuSelect
        label={t("code.mode.label")}
        heading={t("code.mode.label")}
        side="bottom"
        className="m-code-pick"
        value={session.mode}
        disabled={session.state !== "active" || set.isPending}
        onChange={(mode) => set.mutate(sessionModeSchema.parse(mode))}
        options={sessionModeSchema.options.map((mode) => ({
          id: mode,
          label: t(`code.mode.${mode}`),
          hint: t(`code.mode.hints.${mode}`),
        }))}
      />
      {set.error ? (
        <p role="alert" className="m-err">
          {errorText(set.error)}
        </p>
      ) : null}
    </>
  );
}
