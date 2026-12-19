import { useNavigate } from "@tanstack/react-router";
import { usePeople } from "../../manage/queries.ts";
import { useSpace } from "../../space/queries.ts";
import { GatewayPage } from "./gateway-page.tsx";

/** Account settings › Gateway: one's own space, where personal agents live. */
export function OwnGatewayPage() {
  const space = useSpace();
  const people = usePeople(space?.id);
  const navigate = useNavigate();
  if (!space || !people) return null;
  return (
    <GatewayPage
      workspaceId={space.id}
      people={people}
      onBack={() => void navigate({ to: "/settings", replace: true })}
    />
  );
}
