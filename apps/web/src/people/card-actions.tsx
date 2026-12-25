import type { PersonCardDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { RowButton } from "../kit/row.tsx";
import { ConnectCardButton } from "./card-connect.tsx";

/** The card's own actions, in the box under its sections. */
export function CardActions({
  workspaceId,
  card,
  canManage,
  busy,
  onConfirm,
  onMerge,
  onEdit,
  onDelete,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  canManage: boolean;
  busy: boolean;
  onConfirm: () => void;
  onMerge: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("people");
  return (
    <div className="m-box">
      {card.kind !== "member" && card.status === "provisional" ? (
        <RowButton
          chevron={false}
          className="text-accent"
          title={t("card.confirm")}
          disabled={busy}
          onClick={onConfirm}
        />
      ) : null}
      <ConnectCardButton workspaceId={workspaceId} card={card} />
      {card.kind === "member" ? (
        <RowButton chevron={false} title={t("card.edit")} onClick={onEdit} />
      ) : null}
      {card.kind !== "member" && canManage ? (
        <>
          <RowButton
            chevron={false}
            title={t("card.merge")}
            onClick={onMerge}
          />
          <button type="button" className="m-row" onClick={onDelete}>
            <span className="m-tx text-danger">{t("card.delete")}</span>
          </button>
        </>
      ) : null}
    </div>
  );
}
