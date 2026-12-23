import type { DevtoolsEntryType } from "@felis/shared";
import { useTranslation } from "react-i18next";

/** The short name of an entry's kind, in the list's colour column. */
export function EntryLabel({ type }: { type: DevtoolsEntryType }) {
  const { t } = useTranslation("devtools");
  return <span className="m-k">{t(`entryTypes.${type}`)}</span>;
}

/** The little exclamation badge a row carries when it has a problem. */
export function ProblemMark() {
  const { t } = useTranslation("devtools");
  return (
    <span role="img" className="m-pb" aria-label={t("problems.badge")}>
      !
    </span>
  );
}
