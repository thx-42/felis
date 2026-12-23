import type { SafeItemDetail, SafeUse, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Icon } from "../kit/icon.tsx";
import { Face } from "../shell/faces.tsx";

/** Uses, each with the conversation it happened in. */
export function UseList<Use extends SafeUse>({
  uses,
  members,
  workspaceId,
  nameOf,
}: {
  uses: readonly Use[];
  members: SidebarMember[];
  workspaceId: string;
  /** Which secret it was, when the list is not about one. */
  nameOf?: (use: Use) => string | undefined;
}) {
  const { t } = useTranslation("safe");
  const date = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return uses.map((use) => {
    const agent = members.find((one) => one.id === use.agentMemberId);
    const refused = use.verdict !== "allow";
    return (
      <Link
        key={use.id}
        to="/w/$workspaceId/t/$threadId"
        params={{ workspaceId, threadId: use.threadId }}
        className="m-row text-inherit no-underline"
      >
        {agent ? (
          <Face
            size={30}
            who={{
              handle: agent.handle,
              name: agent.displayName,
              appearance: agent.appearance,
            }}
          />
        ) : null}
        <span className="m-tx">
          {[nameOf?.(use), agent?.displayName ?? "?"]
            .filter(Boolean)
            .join(" · ")}
          <p className={refused ? "m-refused" : undefined}>
            {refused
              ? t("item.blocked", {
                  at: date.format(new Date(use.at)),
                  reason: use.reason,
                })
              : date.format(new Date(use.at))}
          </p>
        </span>
        <Icon name="go" />
      </Link>
    );
  });
}

/** Who used it and what the guard refused. */
export function ItemUses({
  item,
  members,
  workspaceId,
}: {
  item: SafeItemDetail;
  members: SidebarMember[];
  workspaceId: string;
}) {
  const { t } = useTranslation("safe");
  return (
    <section>
      <h4 className="m-sub">{t("item.uses")}</h4>
      {item.uses.length === 0 ? (
        <p className="m-guard">{t("item.noUse")}</p>
      ) : null}
      <UseList uses={item.uses} members={members} workspaceId={workspaceId} />
    </section>
  );
}
