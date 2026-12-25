import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { Switch, Tabs } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import type { View } from "./range.ts";

const order: readonly View[] = ["day", "week", "month"];

/** Day, week or month, and the way through time. */
export function AgendaBar({
  view,
  onView,
  onStep,
  onToday,
}: {
  view: View;
  onView: (view: View) => void;
  onStep: (step: number) => void;
  onToday: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-agb">
      <Tabs
        label={t("agenda.views.label")}
        value={view}
        options={order.map((id) => ({ id, label: t(`agenda.views.${id}`) }))}
        onChange={onView}
      />
      <span className="m-gr" />
      <button type="button" className="m-bt m-sm" onClick={onToday}>
        {t("agenda.today")}
      </button>
      <IconButton
        name="left"
        label={t(`agenda.previous.${view}`)}
        onClick={() => onStep(-1)}
      />
      <IconButton
        name="go"
        label={t(`agenda.next.${view}`)}
        onClick={() => onStep(1)}
      />
    </div>
  );
}

export function AutomationsSwitch({
  shown,
  onChange,
}: {
  shown: boolean;
  onChange: (shown: boolean) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <Row
      title={t("agenda.automations.toggle")}
      text={t("agenda.automations.hint")}
      aside={
        <Switch
          label={t("agenda.automations.toggle")}
          checked={shown}
          onChange={onChange}
        />
      }
    />
  );
}
