import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { usePeople } from "../manage/queries.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useProviders } from "../onboarding/queries.ts";
import { worstItems } from "../status/format.ts";
import { useHealth } from "../status/queries.ts";
import { useGatewayOverview } from "./gateway/api.ts";
import { networkName } from "./gateway/helpers.ts";
import { useMcpServers } from "./mcp/queries.ts";
import { useSensors } from "./sensors-queries.ts";
import type { MenuKey } from "./settings-menu.ts";

type Props = { workspaceId: string };

function Value({ children }: { children: ReactNode }) {
  return children ? <span className="m-val">{children}</span> : null;
}

const values: Partial<Record<MenuKey, (props: Props) => ReactNode>> = {
  providers: function FirstProvider({ workspaceId }) {
    const first = useProviders(workspaceId).data?.[0];
    return <Value>{first && providerBrand(first.preset).label}</Value>;
  },
  gateway: function FirstNetwork({ workspaceId }) {
    const first = useGatewayOverview(workspaceId).data?.connections[0];
    return <Value>{first && networkName(first.network)}</Value>;
  },
  sensors: function Sensors({ workspaceId }) {
    return <Value>{useSensors(workspaceId).data?.sensors.length}</Value>;
  },
  mcp: function Servers({ workspaceId }) {
    return <Value>{useMcpServers(workspaceId).data?.length}</Value>;
  },
  members: function Members({ workspaceId }) {
    return <Value>{usePeople(workspaceId)?.members.length}</Value>;
  },
  roles: function Roles({ workspaceId }) {
    return <Value>{usePeople(workspaceId)?.book.roles.length}</Value>;
  },
  status: function State({ workspaceId }) {
    const { t } = useTranslation("settings");
    const items = useHealth(workspaceId).data?.items;
    if (!items) return null;
    const wrong = worstItems(items).length;
    return <Value>{t("menu.status.count", { count: wrong })}</Value>;
  },
};

/** What a setting is at now, at the right of its line on a phone. */
export function EntryValue({ entry, workspaceId }: Props & { entry: MenuKey }) {
  const Shown = values[entry];
  return Shown ? <Shown workspaceId={workspaceId} /> : null;
}
