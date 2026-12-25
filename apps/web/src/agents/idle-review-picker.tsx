import {
  type IdleReviewMode,
  idleReviewModeSchema,
  idleReviewModes,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Row } from "../kit/row.tsx";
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
    <Row
      title={t("idleReview.label")}
      text={t(`idleReview.hints.${value}`)}
      aside={
        <Select
          className="m-stsel"
          label={t("idleReview.label")}
          placeholder={t("idleReview.modes.discreet")}
          value={value}
          options={options}
          onChange={(id) => onChange(idleReviewModeSchema.parse(id))}
        />
      }
    />
  );
}
