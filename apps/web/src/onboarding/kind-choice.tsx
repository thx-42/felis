import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";

const kinds = [
  { key: "workspace", personal: false, icon: "team" },
  { key: "personal", personal: true, icon: "ppl" },
] as const satisfies readonly {
  key: string;
  personal: boolean;
  icon: "team" | "ppl";
}[];

/** Whose the new agent is: this workspace's, or its creator's everywhere. */
export function KindChoice({
  personal,
  onChange,
}: {
  personal: boolean;
  onChange: (personal: boolean) => void;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <fieldset className="m-kind">
      <legend className="m-lb">{t("agent.kind.label")}</legend>
      <div className="m-kind-opts">
        {kinds.map((kind) => {
          const selected = personal === kind.personal;
          return (
            <label
              key={kind.key}
              className={cn("m-kind-opt", selected && "m-on")}
            >
              <input
                type="radio"
                name="agent-kind"
                checked={selected}
                onChange={() => onChange(kind.personal)}
                className="m-kind-input"
              />
              <span className="m-kind-hd">
                <Icon name={kind.icon} />
                <span aria-hidden="true" className="m-kind-dot" />
              </span>
              <b>{t(`agent.kind.${kind.key}.title`)}</b>
              <span>{t(`agent.kind.${kind.key}.text`)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
