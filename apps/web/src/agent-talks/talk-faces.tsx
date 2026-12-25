import type { AgentTalk, SidebarMember } from "@felis/shared";
import { currentLocale } from "../i18n/i18n.ts";
import { MemberFace } from "../org/agent-face.tsx";

/** « Olive et Luna »: the handle of one who left. */
export const talkNames = (talk: AgentTalk, members: readonly SidebarMember[]) =>
  new Intl.ListFormat(currentLocale(), { type: "conjunction" }).format(
    talk.agents.map(
      (agent) =>
        members.find((one) => one.id === agent.memberId)?.displayName ??
        agent.handle,
    ),
  );

export function TalkFaces({
  talk,
  members,
  size,
}: {
  talk: AgentTalk;
  members: readonly SidebarMember[];
  size: number;
}) {
  return (
    <span className="flex flex-none gap-[5px]">
      {talk.agents
        .flatMap(
          ({ memberId }) => members.find((one) => one.id === memberId) ?? [],
        )
        .map((one) => (
          <MemberFace key={one.id} member={one} size={size} />
        ))}
    </span>
  );
}
