import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { HandleSelect } from "../picker/handle-select.tsx";
import {
  type ConfigOf,
  type FocusBinding,
  NumberField,
  type RoomOption,
  roomChoices,
  SelectField,
  TextAreaField,
  TextField,
} from "./node-forms-fields.tsx";
import { SensorField } from "./node-forms-trigger.tsx";

export function MessageForm({
  config,
  onChange,
  register,
  agents,
  humans,
  rooms,
}: {
  config: ConfigOf<"message">;
  onChange: (config: ConfigOf<"message">) => void;
  register: FocusBinding;
  agents: readonly string[];
  humans: readonly string[];
  rooms: readonly RoomOption[];
}): JSX.Element {
  const { t } = useTranslation("workflows");
  const destination = config.destination;

  return (
    <>
      <HandleSelect
        label={t("forms.message.agent")}
        value={config.agent}
        handles={agents}
        kind="agent"
        placeholder={t("forms.choose")}
        onChange={(agent) => onChange({ ...config, agent })}
      />
      <SelectField
        label={t("forms.message.destination")}
        value={destination.kind}
        options={[
          { value: "dm", label: t("forms.message.dm") },
          { value: "room", label: t("forms.message.room") },
        ]}
        onChange={(kind) =>
          onChange({
            ...config,
            destination:
              kind === "dm"
                ? { kind: "dm", human: humans[0] ?? "" }
                : { kind: "room", roomId: rooms[0]?.id ?? "" },
          })
        }
      />
      {destination.kind === "dm" ? (
        <HandleSelect
          label={t("forms.message.human")}
          value={destination.human}
          handles={humans}
          kind="human"
          placeholder={t("forms.choose")}
          onChange={(human) =>
            onChange({ ...config, destination: { kind: "dm", human } })
          }
        />
      ) : (
        <SelectField
          label={t("forms.message.roomChoice")}
          value={destination.roomId}
          options={roomChoices(rooms, destination.roomId, t("forms.choose"))}
          onChange={(roomId) =>
            onChange({ ...config, destination: { kind: "room", roomId } })
          }
        />
      )}
      <TextAreaField
        label={t("forms.message.text")}
        value={config.text}
        rows={2}
        onFocus={register}
        onChange={(text) => onChange({ ...config, text })}
      />
    </>
  );
}

export function NotifyForm({
  config,
  onChange,
  register,
  humans,
}: {
  config: ConfigOf<"notify">;
  onChange: (config: ConfigOf<"notify">) => void;
  register: FocusBinding;
  humans: readonly string[];
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <HandleSelect
        label={t("forms.notify.human")}
        value={config.human}
        handles={humans}
        kind="human"
        placeholder={t("forms.choose")}
        onChange={(human) => onChange({ ...config, human })}
      />
      <TextField
        label={t("forms.notify.title")}
        value={config.title}
        maxLength={120}
        onFocus={register}
        onChange={(title) => onChange({ ...config, title })}
      />
      <TextAreaField
        label={t("forms.notify.body")}
        value={config.body}
        rows={3}
        onFocus={register}
        onChange={(body) => onChange({ ...config, body })}
      />
    </>
  );
}

export function CalendarEventForm({
  config,
  onChange,
  register,
}: {
  config: ConfigOf<"calendar_event">;
  onChange: (config: ConfigOf<"calendar_event">) => void;
  register: FocusBinding;
}): JSX.Element {
  const { t } = useTranslation("workflows");
  return (
    <>
      <SensorField
        kind="caldav"
        sensor={config.sensor}
        onChange={(sensor) => onChange({ ...config, sensor })}
      />
      <TextField
        label={t("forms.calendarEvent.title")}
        value={config.title}
        maxLength={200}
        onFocus={register}
        onChange={(title) => onChange({ ...config, title })}
      />
      <TextField
        label={t("forms.calendarEvent.start")}
        value={config.start}
        maxLength={200}
        onFocus={register}
        onChange={(start) => onChange({ ...config, start })}
      />
      <NumberField
        label={t("forms.calendarEvent.duration")}
        value={config.durationMinutes}
        min={1}
        max={10_080}
        onChange={(durationMinutes) => onChange({ ...config, durationMinutes })}
      />
    </>
  );
}
