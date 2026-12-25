import { useTranslation } from "react-i18next";
import type { GraphIssue } from "./graph-edit.ts";

/** The first rule the graph breaks, and how many others follow it. */
export function IssueBanner({ issues }: { issues: readonly GraphIssue[] }) {
  const { t } = useTranslation("workflows");
  const first = issues[0];
  if (first === undefined) return null;
  return (
    <div role="status" className="wf-issue-banner">
      {/* The key varies with the rule, and its values come with it. */}
      {(t as (key: string, values: Record<string, string>) => string)(
        `issues.${first.key}`,
        first.values,
      )}
      {issues.length > 1 ? (
        <span className="wf-issue-more">
          {t("issues.more", { count: issues.length - 1 })}
        </span>
      ) : null}
    </div>
  );
}
