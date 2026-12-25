import type { SkillRevision } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { dateLabel } from "./skill-format.ts";

function RevisionRow({
  revision,
  skillName,
  restoring,
  onRestore,
}: {
  revision: SkillRevision;
  skillName: string;
  restoring: boolean;
  onRestore: (revision: SkillRevision) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const author = revision.author?.name ?? t("library.skills.unknownAuthor");
  const restore = () => {
    if (
      !window.confirm(t("library.skills.restoreConfirm", { name: skillName }))
    )
      return;
    onRestore(revision);
  };
  return (
    <Row
      title={t(`library.skills.actions.${revision.action}`)}
      text={t("library.skills.historyLine", {
        name: author,
        date: dateLabel(revision.createdAt, i18n.language),
      })}
      aside={
        revision.action === "delete" ? null : (
          <Button
            variant="secondary"
            size="sm"
            title={t("library.skills.restore")}
            disabled={restoring}
            onClick={restore}
          >
            {t("library.skills.restoreIt")}
          </Button>
        )
      }
    />
  );
}

/** The skill's latest revisions, newest first, each restorable but a deletion. */
export function SkillHistory({
  skillName,
  revisions,
  restoring,
  onRestore,
}: {
  skillName: string;
  revisions: readonly SkillRevision[] | undefined;
  restoring: boolean;
  onRestore: (revision: SkillRevision) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  return (
    <Box title={t("library.skills.history")}>
      {revisions?.length ? (
        revisions.map((revision) => (
          <RevisionRow
            key={revision.id}
            revision={revision}
            skillName={skillName}
            restoring={restoring}
            onRestore={onRestore}
          />
        ))
      ) : (
        <Row
          title={t(
            revisions ? "library.skills.historyEmpty" : "common:loading",
          )}
        />
      )}
    </Box>
  );
}
