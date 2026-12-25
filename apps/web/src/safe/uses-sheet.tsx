import type {
  SafeItemSummary,
  SafeUseLine,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Sheet } from "../kit/sheet.tsx";
import { UseList } from "./item-uses.tsx";

/** Who used which secret this month, across the vaults the reader sees. */
export function UsesSheet({
  uses,
  items,
  members,
  workspaceId,
  onClose,
}: {
  uses: SafeUseLine[];
  items: SafeItemSummary[];
  members: SidebarMember[];
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <Sheet title={t("uses.title")} onClose={onClose}>
      {uses.length === 0 ? <p className="m-guard">{t("uses.none")}</p> : null}
      <UseList
        uses={uses}
        members={members}
        workspaceId={workspaceId}
        nameOf={(use) => items.find((item) => item.id === use.itemId)?.name}
      />
    </Sheet>
  );
}
