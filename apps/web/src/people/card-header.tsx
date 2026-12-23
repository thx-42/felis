import type { Circle, PersonCardDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { MenuSelect } from "../ui/menu-select.tsx";
import type { PeopleLookup } from "./people-lookup.ts";
import { Avatar, VerifyChip } from "./people-parts.tsx";

function CircleMenu({
  circles,
  current,
  onChange,
}: {
  circles: readonly Circle[];
  current: string;
  onChange: (circleId: string) => void;
}) {
  const { t } = useTranslation("people");
  if (circles.length === 0) return null;
  return (
    <MenuSelect
      label={t("card.circle")}
      value={current}
      options={circles.map((circle) => ({
        id: circle.id,
        label: circle.name,
      }))}
      onChange={onChange}
      className="chip h-6 gap-1 rounded-full border border-line bg-raised px-2.5 text-xs text-ink-2 hover:bg-hover"
    />
  );
}

function CardActions({
  card,
  canManage,
  busy,
  onConfirm,
  onMerge,
  onEdit,
  onDelete,
}: {
  card: PersonCardDetail;
  canManage: boolean;
  busy: boolean;
  onConfirm: () => void;
  onMerge: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("people");
  if (card.kind === "member") {
    return (
      <Button variant="secondary" onClick={onEdit}>
        {t("card.edit")}
      </Button>
    );
  }
  return (
    <>
      {card.status === "provisional" ? (
        <Button variant="accent" disabled={busy} onClick={onConfirm}>
          {t("card.confirm")}
        </Button>
      ) : null}
      {canManage ? (
        <>
          <Button variant="secondary" onClick={onMerge}>
            {t("card.merge")}
          </Button>
          <Button variant="ghost" className="text-danger" onClick={onDelete}>
            {t("card.delete")}
          </Button>
        </>
      ) : null}
    </>
  );
}

function kindLabel(
  card: PersonCardDetail,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string {
  if (card.kind !== "member") return t(`kinds.${card.kind}`);
  const member = lookup.members.find((entry) => entry.id === card.memberId);
  if (member?.title?.trim()) return member.title;
  return t(`kinds.${member?.kind === "agent" ? "agent" : "member"}`);
}

function addedLine(
  card: PersonCardDetail,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string | null {
  // Where its facts come from is shown in the Sources tab.
  if (card.createdByMemberId === null || card.originDocPath) return null;
  const name = lookup.nameOf(card.createdByMemberId) ?? t("card.someone");
  return t("card.addedBy", { name });
}

/** The head of a card: avatar, name, circle, state, origin and actions. */
export function CardHeader({
  card,
  circles,
  lookup,
  canManage,
  busy,
  onCircle,
  onConfirm,
  onMerge,
  onEdit,
  onDelete,
  connect,
}: {
  card: PersonCardDetail;
  circles: readonly Circle[];
  lookup: PeopleLookup;
  canManage: boolean;
  busy: boolean;
  onCircle: (circleId: string) => void;
  onConfirm: () => void;
  onMerge: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** « Connect to an agent », when it applies. */
  connect?: ReactNode;
}) {
  const { t } = useTranslation("people");
  const added = addedLine(card, lookup, t);
  return (
    <header className="flex flex-wrap items-start gap-4">
      <Avatar name={card.name} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h1 className="text-[28px] font-semibold tracking-[-0.01em]">
          {card.name}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
          <span>{kindLabel(card, lookup, t)}</span>
          {canManage ? (
            <CircleMenu
              circles={circles}
              current={card.circleId}
              onChange={onCircle}
            />
          ) : null}
          {card.status === "provisional" ? <VerifyChip /> : null}
        </div>
        {added === null ? null : <p className="text-xs text-ink-3">{added}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {connect}
        <CardActions
          card={card}
          canManage={canManage}
          busy={busy}
          onConfirm={onConfirm}
          onMerge={onMerge}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>
    </header>
  );
}
