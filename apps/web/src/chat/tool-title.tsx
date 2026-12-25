import { useTranslation } from "react-i18next";
import { ServiceLogo } from "../ui/service-logo.tsx";
import { MentionButton } from "./mentions.tsx";
import type { ToolView } from "./tool-view.ts";

/** "Using <tool> from <logo> <provider>". */
export function ToolTitle({ view }: { view: ToolView }) {
  const { t } = useTranslation("chat");
  return (
    <span className="m-dtl">
      {view.sentence || !view.provider ? null : <span>{t("tool.using")}</span>}
      <strong className="font-normal">{view.name}</strong>
      {view.talksWith ? <MentionButton handle={view.talksWith} /> : null}
      {view.provider ? (
        <>
          <span>{t("tool.from")}</span>
          <span className="flex items-center gap-[5px]">
            <ServiceLogo
              name={view.provider.server}
              title={view.provider.title}
              small
            />
            {view.provider.title}
          </span>
        </>
      ) : null}
    </span>
  );
}
