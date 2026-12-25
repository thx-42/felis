import type { Circle, PersonCardDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { MenuSelect } from "../ui/menu-select.tsx";
import { roleFact } from "./card-role.ts";
import type { PeopleLookup } from "./people-lookup.ts";
import { VerifyChip } from "./people-parts.tsx";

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
      inline
      label={t("card.circle")}
      value={current}
      options={circles.map((circle) => ({
        id: circle.id,
        label: circle.name,
      }))}
      onChange={onChange}
      className="m-pc2"
    />
  );
}

function kindLabel(
  card: PersonCardDetail,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string {
  const member =
    card.memberId === null
      ? undefined
      : lookup.members.find((entry) => entry.id === card.memberId);
  const role = member?.title?.trim() || roleFact(card.facts);
  if (role) return role;
  if (card.kind !== "member") return t(`kinds.${card.kind}`);
  return t(`kinds.${member?.kind === "agent" ? "agent" : "member"}`);
}

function addedLine(
  card: PersonCardDetail,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string | null {
  // Where its facts come from is shown in the sources of the card.
  if (card.createdByMemberId === null || card.originDocPath) return null;
  const name = lookup.nameOf(card.createdByMemberId) ?? t("card.someone");
  return t("card.addedBy", { name });
}

/** The head of a card: its icon, name, circle, state and origin. */
export function CardHeader({
  card,
  circles,
  lookup,
  canManage,
  onCircle,
}: {
  card: PersonCardDetail;
  circles: readonly Circle[];
  lookup: PeopleLookup;
  canManage: boolean;
  onCircle: (circleId: string) => void;
}) {
  const { t } = useTranslation("people");
  const added = addedLine(card, lookup, t);
  const circle =
    circles.find((entry) => entry.id === card.circleId)?.name ?? card.circleId;
  return (
    <>
      <Dither className="m-top" style={skin({ h: hueFor(card.circleId) })} />
      <div className="m-hero">
        <span className="m-ic m-pico">
          <Icon name={card.kind === "company" ? "biz" : "ppl"} />
        </span>
        <h1>{card.name}</h1>
        <p>
          {canManage
            ? kindLabel(card, lookup, t)
            : t("card.circleLine", {
                kind: kindLabel(card, lookup, t),
                circle,
              })}
        </p>
        {card.status === "provisional" ? <VerifyChip /> : null}
        {added === null ? null : <p className="m-note">{added}</p>}
        {canManage ? (
          <CircleMenu
            circles={circles}
            current={card.circleId}
            onChange={onCircle}
          />
        ) : null}
      </div>
    </>
  );
}
