import {
  type IdleReviewMode,
  idleReviewModeSchema,
  idleReviewModes,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Select, type SelectOption } from "../ui/select.tsx";

/** Lets a human pick how the agent behaves when left idle with open threads. */
export function IdleReviewPicker({
  value,
  onChange,
}: {
  value: IdleReviewMode;
  onChange: (mode: IdleReviewMode) => void;
}) {
  const { t } = useTranslation("agents");
  const options: SelectOption[] = idleReviewModes.map((mode) => ({
    id: mode,
    label: t(`idleReview.modes.${mode}`),
  }));
  return (
    <div className="flex flex-col gap-1.5">
      <Select
        label={t("idleReview.label")}
        placeholder={t("idleReview.modes.discreet")}
        value={value}
        options={options}
        onChange={(id) => onChange(idleReviewModeSchema.parse(id))}
      />
      <p className="t3 text-xs">{t(`idleReview.hints.${value}`)}</p>
    </div>
  );
}
