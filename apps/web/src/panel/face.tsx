import type { Panel } from "@felis/shared";
import { CatAvatar } from "../avatar/cat-avatar.tsx";

export function Face({
  agent,
  size = 30,
}: {
  agent: Panel["working"][number]["agent"];
  size?: number;
}) {
  return (
    <span className="av av-cat" style={{ width: size, height: size }}>
      <CatAvatar
        seed={agent.name}
        kind="agent"
        appearance={agent.appearance}
        size={Math.round(size * 0.74)}
      />
    </span>
  );
}
