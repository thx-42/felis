import { useTranslation } from "react-i18next";
import { RowButton } from "../kit/row.tsx";
import { showDevtools, useHasDevtools } from "./open-devtools.ts";

/** On a conversation's sheet: what its agents received, did and cost. */
export function DevtoolsLine({
  threadId,
  onOpen,
}: {
  threadId: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation("devtools");
  if (!useHasDevtools()) return null;
  return (
    <div className="m-box">
      <RowButton
        title={t("title")}
        text={t("lineHint")}
        onClick={() => {
          onOpen();
          showDevtools(threadId);
        }}
      />
    </div>
  );
}
