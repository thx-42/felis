import {
  type ForThem,
  hasRight,
  isOwner,
  mergeForThem,
  roleRights,
  rolesOf,
  type SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { MemberFace } from "../org/agent-face.tsx";
import { answerHue } from "./phrase.tsx";
import type { People } from "./queries.ts";
import { giving, refusalText, type T } from "./refusal.ts";

type Answer = keyof typeof answerHue;
const lines = [
  "talk",
  "others",
  "create",
  "receive",
  "send",
  "delete",
  "calendar",
  "mailread",
  "mailsend",
  "remind",
  "web",
  "computer",
  "pay",
  "vault",
  "manage",
] as const satisfies readonly (keyof ForThem)[];

/** What the member comes to with all its roles: a person asks, an agent acts. */
function sortedRights(t: T, people: People, member: SidebarMember) {
  const { book } = people;
  const by: Record<Answer, string[]> = { y: [], a: [], n: [] };
  if (member.kind === "agent" || isOwner(book, member.id)) {
    for (const right of roleRights) {
      by[hasRight(book, member.id, right) ? "y" : "n"].push(
        t(`rights.${right}.name`),
      );
    }
    return by;
  }
  const merged = mergeForThem(
    rolesOf(book, member.id).map((role) => role.forThem),
  );
  for (const key of lines) by[merged[key]].push(t(`forThem.${key}`));
  return by;
}

/** One member seen through its roles, and the roles it may be given. */
export function MemberRights({
  people,
  member,
  disabled,
  onGive,
  onClose,
}: {
  people: People;
  member: SidebarMember;
  disabled: boolean;
  onGive: (roleId: string, held: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("manage");
  const { book, self } = people;
  const by = sortedRights(t, people, member);
  const owner = isOwner(book, member.id);
  return (
    <div className="m-pan m-rvp">
      <div className="m-flx">
        <MemberFace member={member} size={52} />
        <span className="m-gr">
          <h3>{member.displayName}</h3>
          <p>
            {t(
              member.kind === "agent"
                ? "seen.agent"
                : member.id === self
                  ? "seen.you"
                  : "seen.person",
            )}
          </p>
        </span>
        <IconButton name="x" label={t("seen.close")} onClick={onClose} />
      </div>
      <div className="m-can">
        {(["y", "a", "n"] as const).map((answer) => (
          <div key={answer} style={skin({ h: answerHue[answer] })}>
            <small>{t(`seen.${answer}`)}</small>
            {by[answer].map((text) => (
              <span key={text}>{text}</span>
            ))}
            {by[answer].length === 0 ? (
              <span className="m-no">{t("seen.nothing")}</span>
            ) : null}
          </div>
        ))}
      </div>
      {owner ? (
        <p>{t("seen.owner")}</p>
      ) : book.roles.length > 0 ? (
        <>
          <small className="m-lb">{t("seen.roles")}</small>
          <span className="m-chs">
            {book.roles.map((role) => {
              const held = role.memberIds.includes(member.id);
              const { refusal, leaves } = giving(book, {
                actor: self,
                target: member.id,
                role,
              });
              return (
                <button
                  key={role.id}
                  type="button"
                  className={cn(held && "m-on")}
                  aria-pressed={held}
                  disabled={disabled || refusal !== undefined}
                  title={
                    refusal
                      ? refusalText(t, refusal, member.displayName)
                      : leaves && t("leaves", { team: leaves.name })
                  }
                  onClick={() => onGive(role.id, !held)}
                >
                  {role.name}
                </button>
              );
            })}
          </span>
        </>
      ) : null}
    </div>
  );
}
