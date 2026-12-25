import { useTranslation } from "react-i18next";
import { Select } from "../ui/select.tsx";

export function SelectField({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  className?: string;
}) {
  return (
    <div className="field label">
      {label}
      <Select
        label={label}
        value={value}
        {...(className !== undefined && { className })}
        options={options.map((option) => ({
          id: option.value,
          label: option.label,
        }))}
        onChange={onChange}
      />
    </div>
  );
}

/** The rooms to place in a category, as checkboxes. */
export function RoomPicker({
  rooms,
  picked,
  onPick,
}: {
  rooms: readonly { id: string; name: string | null }[];
  picked: readonly string[];
  onPick: (update: (current: readonly string[]) => readonly string[]) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset className="grid gap-x-[13px] gap-y-[5px] sm:grid-cols-2">
      <legend className="label mb-[5px] sm:col-span-2">
        {t("roomPicker.title")}
      </legend>
      {rooms.map((room) => (
        <label key={room.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={picked.includes(room.id)}
            onChange={() =>
              onPick((current) =>
                current.includes(room.id)
                  ? current.filter((id) => id !== room.id)
                  : [...current, room.id],
              )
            }
          />
          # {room.name ?? t("unnamed")}
        </label>
      ))}
    </fieldset>
  );
}
