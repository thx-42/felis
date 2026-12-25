import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { toneOf, worstItems } from "./format.ts";
import { useHealth } from "./queries.ts";

/** One line when something is wrong: red on errors, amber on warnings. */
export function StatusAlert({
  workspaceId,
}: {
  workspaceId: string | undefined;
}) {
  const { t } = useTranslation("status");
  const items = useHealth(workspaceId).data?.items ?? [];
  const tone = toneOf(items);
  const problems = worstItems(items);
  const [worst] = problems;
  if (workspaceId === undefined || tone === "ok" || worst === undefined) {
    return null;
  }
  const error = tone === "err";
  return (
    <Link
      to="/w/$workspaceId/status"
      params={{ workspaceId }}
      {...(problems.length === 1 && { search: { open: worst.id } })}
      className="m-al8"
      data-tone={tone}
    >
      <i />
      <span className="min-w-0 flex-1 truncate">
        {problems.length === 1
          ? t("alert.one", { name: worst.name })
          : t(error ? "alert.summary.errors" : "alert.summary.warnings", {
              count: problems.length,
            })}
      </span>
      <Icon name="go" />
    </Link>
  );
}
